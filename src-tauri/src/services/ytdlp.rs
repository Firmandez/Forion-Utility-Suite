use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Arc, OnceLock};

use anyhow::{anyhow, bail, Context};
use regex::Regex;
use serde_json::Value;
use tauri::{Emitter, Manager};
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::Command as TokioCommand;
use tokio::sync::Mutex;

use crate::models::{
    YtdlpAvailabilityPayload, YtdlpDownloadOptions, YtdlpDownloadResult, YtdlpFormatInfo,
    YtdlpProgressPayload, YtdlpUpdateResult, YtdlpVideoInfo,
};

const YTDLP_PROGRESS_EVENT: &str = "ytdlp-download-progress";

/// Relative path from the resource directory to the bundled tools folder.
const TOOLS_SUBDIR: &str = "resources/tools/yt-dlp";

static PROGRESS_RE: OnceLock<Regex> = OnceLock::new();
static PROGRESS_SIMPLE_RE: OnceLock<Regex> = OnceLock::new();

/// Shared state to track active yt-dlp child processes for cancellation.
#[derive(Default)]
pub struct YtdlpState {
    pub active_downloads: Arc<Mutex<HashMap<String, tokio::process::Child>>>,
}

// ---------------------------------------------------------------------------
// Path resolution
// ---------------------------------------------------------------------------

/// Resolve candidate tool directories in priority order:
/// 1. `<resource_dir>/resources/tools/yt-dlp`
/// 2. `<exe_dir>/resources/tools/yt-dlp` and `<exe_dir>`
/// 3. `CARGO_MANIFEST_DIR/resources/tools/yt-dlp` (dev builds only)
fn candidate_tool_dirs_from(
    resource_dir: Option<PathBuf>,
    exe_dir: Option<PathBuf>,
) -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    if let Some(res_dir) = resource_dir {
        dirs.push(res_dir.join(TOOLS_SUBDIR));
    }
    if let Some(exe) = exe_dir {
        dirs.push(exe.join(TOOLS_SUBDIR));
        dirs.push(exe);
    }
    #[cfg(debug_assertions)]
    {
        dirs.push(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join(TOOLS_SUBDIR));
    }
    dirs
}

fn resolve_tools_dirs(app_handle: &tauri::AppHandle) -> Vec<PathBuf> {
    let resource_dir = app_handle.path().resource_dir().ok();
    let exe_dir = std::env::current_exe()
        .ok()
        .and_then(|path| path.parent().map(PathBuf::from));
    candidate_tool_dirs_from(resource_dir, exe_dir)
}

fn resolve_tool_in_dirs(dirs: &[PathBuf], tool_name: &str) -> PathBuf {
    for dir in dirs {
        let candidate = dir.join(tool_name);
        if candidate.is_file() {
            return candidate;
        }
    }
    // Fallback to PATH
    PathBuf::from(tool_name)
}

fn resolve_ffmpeg_dir_in_dirs(dirs: &[PathBuf], ffmpeg_name: &str) -> Option<PathBuf> {
    for dir in dirs {
        if dir.join(ffmpeg_name).is_file() {
            return Some(dir.clone());
        }
    }
    None
}

/// Resolve the full path to a bundled tool (e.g. `yt-dlp.exe`, `ffmpeg.exe`).
fn resolve_tool_path(app_handle: &tauri::AppHandle, tool_name: &str) -> PathBuf {
    let dirs = resolve_tools_dirs(app_handle);
    resolve_tool_in_dirs(&dirs, tool_name)
}

/// Resolve the directory containing the bundled ffmpeg/ffprobe, if available.
fn resolve_ffmpeg_dir(app_handle: &tauri::AppHandle) -> Option<PathBuf> {
    let dirs = resolve_tools_dirs(app_handle);
    let ffmpeg_name = if cfg!(target_os = "windows") {
        "ffmpeg.exe"
    } else {
        "ffmpeg"
    };
    resolve_ffmpeg_dir_in_dirs(&dirs, ffmpeg_name)
}

// ---------------------------------------------------------------------------
// Availability check
// ---------------------------------------------------------------------------

/// Check if yt-dlp and ffmpeg are available (bundled or in PATH).
pub async fn check_ytdlp_available_payload(
    app_handle: &tauri::AppHandle,
) -> anyhow::Result<YtdlpAvailabilityPayload> {
    let ytdlp_path = resolve_tool_path(app_handle, if cfg!(target_os = "windows") { "yt-dlp.exe" } else { "yt-dlp" });
    let ffmpeg_path = resolve_tool_path(app_handle, if cfg!(target_os = "windows") { "ffmpeg.exe" } else { "ffmpeg" });

    let ytdlp_result = run_tool_version(&ytdlp_path, "--version").await;
    // ffmpeg uses a single-dash `-version` flag, not `--version`
    let ffmpeg_available = run_tool_version(&ffmpeg_path, "-version").await.is_ok();

    Ok(YtdlpAvailabilityPayload {
        ytdlp_available: ytdlp_result.is_ok(),
        ytdlp_version: ytdlp_result.ok(),
        ffmpeg_available,
    })
}

/// Run a tool with its version flag and return the first line of stdout.
async fn run_tool_version(tool_path: &PathBuf, version_flag: &str) -> anyhow::Result<String> {
    let mut cmd = TokioCommand::new(tool_path);
    cmd.arg(version_flag);
    #[cfg(target_os = "windows")]
    {
        cmd.creation_flags(0x08000000);
    }
    cmd.kill_on_drop(true);

    let tool_display = tool_path.display();
    let output = cmd
        .output()
        .await
        .context(format!("{tool_display} is not available"))?;

    if !output.status.success() {
        bail!("{tool_display} exited with non-zero status");
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    let version = stdout.lines().next().unwrap_or("").trim().to_string();

    if version.is_empty() {
        bail!("{tool_display} returned empty version");
    }

    Ok(version)
}

// ---------------------------------------------------------------------------
// Fetch video info
// ---------------------------------------------------------------------------

/// Fetch video metadata and available formats using `yt-dlp -J`.
pub async fn fetch_ytdlp_info_payload(
    app_handle: &tauri::AppHandle,
    url: String,
) -> anyhow::Result<YtdlpVideoInfo> {
    validate_url(&url)?;

    let ytdlp_path = resolve_tool_path(app_handle, if cfg!(target_os = "windows") { "yt-dlp.exe" } else { "yt-dlp" });

    let mut cmd = TokioCommand::new(&ytdlp_path);
    cmd.args(["-J", "--no-playlist", "--no-warnings"]);

    if let Some(ffmpeg_dir) = resolve_ffmpeg_dir(app_handle) {
        cmd.arg("--ffmpeg-location");
        cmd.arg(ffmpeg_dir);
    }

    cmd.arg("--");
    cmd.arg(&url);

    #[cfg(target_os = "windows")]
    {
        cmd.creation_flags(0x08000000);
    }
    cmd.kill_on_drop(true);

    let output = tokio::time::timeout(std::time::Duration::from_secs(30), cmd.output())
        .await
        .context("yt-dlp timed out while fetching video info")?
        .context("Failed to run yt-dlp. Is it installed and in PATH?")?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        let error_msg = stderr
            .lines()
            .find(|line| line.contains("ERROR"))
            .unwrap_or("yt-dlp failed to fetch video information.")
            .trim();
        bail!("{error_msg}");
    }

    let json: Value =
        serde_json::from_slice(&output.stdout).context("Failed to parse yt-dlp JSON output")?;

    parse_video_info(&json)
}

// ---------------------------------------------------------------------------
// Parse helpers
// ---------------------------------------------------------------------------

/// Parse the JSON output from yt-dlp -J into our structured type.
fn parse_video_info(json: &Value) -> anyhow::Result<YtdlpVideoInfo> {
    let title = json["title"]
        .as_str()
        .unwrap_or("Unknown Title")
        .to_string();

    let formats = json["formats"]
        .as_array()
        .map(|arr| arr.iter().filter_map(parse_format_info).collect())
        .unwrap_or_default();

    Ok(YtdlpVideoInfo {
        title,
        uploader: json["uploader"].as_str().map(ToOwned::to_owned),
        duration: json["duration"].as_f64(),
        duration_string: json["duration_string"].as_str().map(ToOwned::to_owned),
        thumbnail: json["thumbnail"].as_str().map(ToOwned::to_owned),
        webpage_url: json["webpage_url"].as_str().map(ToOwned::to_owned),
        description: json["description"]
            .as_str()
            .map(|d| d.chars().take(300).collect()),
        view_count: json["view_count"].as_u64(),
        upload_date: json["upload_date"].as_str().map(ToOwned::to_owned),
        formats,
        is_playlist: json["_type"].as_str() == Some("playlist"),
        playlist_count: json["playlist_count"].as_u64(),
    })
}

/// Parse a single format entry from yt-dlp JSON.
fn parse_format_info(format: &Value) -> Option<YtdlpFormatInfo> {
    let format_id = format["format_id"].as_str()?.to_string();
    let extension = format["ext"].as_str().unwrap_or("unknown").to_string();
    let vcodec = format["vcodec"].as_str().map(ToOwned::to_owned);
    let acodec = format["acodec"].as_str().map(ToOwned::to_owned);

    let has_video = vcodec.as_deref().map(|v| v != "none").unwrap_or(false);
    let has_audio = acodec.as_deref().map(|a| a != "none").unwrap_or(false);

    Some(YtdlpFormatInfo {
        format_id,
        extension,
        resolution: format["resolution"].as_str().map(ToOwned::to_owned),
        fps: format["fps"].as_f64(),
        filesize: format["filesize"].as_u64(),
        filesize_approx: format["filesize_approx"].as_u64(),
        vcodec,
        acodec,
        abr: format["abr"].as_f64(),
        vbr: format["vbr"].as_f64(),
        format_note: format["format_note"].as_str().map(ToOwned::to_owned),
        has_video,
        has_audio,
    })
}

// ---------------------------------------------------------------------------
// Download
// ---------------------------------------------------------------------------

/// Start a yt-dlp download, streaming progress events to the frontend.
pub async fn start_ytdlp_download_payload(
    window: tauri::Window,
    state: tauri::State<'_, YtdlpState>,
    options: YtdlpDownloadOptions,
) -> anyhow::Result<YtdlpDownloadResult> {
    validate_url(&options.url)?;
    validate_output_folder(&options.output_folder)?;
    validate_download_options(&options)?;

    let download_id = options.download_id.clone();
    let app_handle = window.app_handle().clone();
    let window_label = window.label().to_string();

    let ytdlp_path = resolve_tool_path(&app_handle, if cfg!(target_os = "windows") { "yt-dlp.exe" } else { "yt-dlp" });
    let ffmpeg_dir = resolve_ffmpeg_dir(&app_handle);

    // Build the yt-dlp command arguments
    let args = build_download_args(&options, ffmpeg_dir.as_deref());

    let mut cmd = TokioCommand::new(&ytdlp_path);
    cmd.args(&args);
    cmd.stdout(std::process::Stdio::piped());
    cmd.stderr(std::process::Stdio::piped());
    #[cfg(target_os = "windows")]
    {
        cmd.creation_flags(0x08000000);
    }
    cmd.kill_on_drop(true);

    // Emit initial progress
    emit_ytdlp_progress(
        &app_handle,
        &window_label,
        &download_id,
        "downloading",
        0.0,
        None,
        None,
        None,
        None,
        "Starting download...",
    )?;

    let mut child = cmd.spawn().context(
        "Failed to start yt-dlp. Make sure yt-dlp is bundled or available in PATH.",
    )?;

    // Take stdout/stderr before moving child into state
    let child_stdout = child.stdout.take();
    let child_stderr = child.stderr.take();

    {
        let mut downloads = state.active_downloads.lock().await;
        downloads.insert(download_id.clone(), child);
    }

    let progress_regex: &'static Regex = PROGRESS_RE.get_or_init(|| {
        Regex::new(r"\[download\]\s+(\d+\.?\d*)%\s+of\s+~?\s*(\S+)\s+at\s+(\S+)\s+ETA\s+(\S+)")
            .expect("PROGRESS_RE pattern is valid")
    });

    let progress_simple_regex: &'static Regex = PROGRESS_SIMPLE_RE.get_or_init(|| {
        Regex::new(r"\[download\]\s+(\d+\.?\d*)%\s+of\s+~?\s*(\S+)")
            .expect("PROGRESS_SIMPLE_RE pattern is valid")
    });

    let expected_streams = if options.download_type == "audio" { 1 } else { 2 };

    // Read stdout for progress
    let dl_id_stdout = download_id.clone();
    let ah_stdout = app_handle.clone();
    let wl_stdout = window_label.clone();

    let stdout_task = tokio::spawn(async move {
        if let Some(stdout) = child_stdout {
            let mut tracker = DownloadProgressTracker::new(expected_streams);
            let reader = BufReader::new(stdout);
            let mut lines = reader.lines();

            while let Ok(Some(line)) = lines.next_line().await {
                if let Some(parsed) = tracker.process_line(&line, progress_regex, progress_simple_regex) {
                    let message = parsed.message.as_deref().unwrap_or(&line);
                    let _ = emit_ytdlp_progress(
                        &ah_stdout,
                        &wl_stdout,
                        &dl_id_stdout,
                        "downloading",
                        parsed.percent,
                        parsed.speed.as_deref(),
                        parsed.eta.as_deref(),
                        None,
                        parsed.total.as_deref(),
                        message,
                    );
                }
            }
        }
    });

    // Read stderr for errors/info
    let dl_id_stderr = download_id.clone();
    let ah_stderr = app_handle.clone();
    let wl_stderr = window_label.clone();

    let stderr_task = tokio::spawn(async move {
        let mut error_lines = Vec::new();
        if let Some(stderr) = child_stderr {
            let reader = BufReader::new(stderr);
            let mut lines = reader.lines();

            while let Ok(Some(line)) = lines.next_line().await {
                if !line.trim().is_empty() {
                    error_lines.push(line.clone());
                    let _ = emit_ytdlp_progress(
                        &ah_stderr,
                        &wl_stderr,
                        &dl_id_stderr,
                        "downloading",
                        -1.0,
                        None,
                        None,
                        None,
                        None,
                        &line,
                    );
                }
            }
        }
        error_lines
    });

    // Wait for both readers to finish
    let _ = stdout_task.await;
    let error_lines = stderr_task.await.unwrap_or_default();

    // Wait for the child process to exit
    let exit_status = {
        let mut downloads = state.active_downloads.lock().await;
        if let Some(mut child) = downloads.remove(&download_id) {
            child.wait().await.ok()
        } else {
            // Process was already removed (cancelled)
            emit_ytdlp_progress(
                &app_handle,
                &window_label,
                &download_id,
                "cancelled",
                0.0,
                None,
                None,
                None,
                None,
                "Download cancelled.",
            )?;

            return Ok(YtdlpDownloadResult {
                download_id,
                status: "cancelled".into(),
                output_path: None,
                message: "Download was cancelled.".into(),
            });
        }
    };

    let success = exit_status.map(|s| s.success()).unwrap_or(false);

    if success {
        emit_ytdlp_progress(
            &app_handle,
            &window_label,
            &download_id,
            "completed",
            100.0,
            None,
            None,
            None,
            None,
            "Download completed successfully.",
        )?;

        Ok(YtdlpDownloadResult {
            download_id,
            status: "completed".into(),
            output_path: Some(options.output_folder),
            message: "Download completed successfully.".into(),
        })
    } else {
        let error_summary = error_lines
            .iter()
            .find(|line| line.contains("ERROR"))
            .cloned()
            .unwrap_or_else(|| "yt-dlp download failed.".into());

        emit_ytdlp_progress(
            &app_handle,
            &window_label,
            &download_id,
            "failed",
            0.0,
            None,
            None,
            None,
            None,
            &error_summary,
        )?;

        Ok(YtdlpDownloadResult {
            download_id,
            status: "failed".into(),
            output_path: None,
            message: error_summary,
        })
    }
}

// ---------------------------------------------------------------------------
// Cancel
// ---------------------------------------------------------------------------

/// Cancel an active yt-dlp download by killing the child process.
pub async fn cancel_ytdlp_download_payload(
    state: tauri::State<'_, YtdlpState>,
    download_id: String,
) -> anyhow::Result<()> {
    let mut downloads = state.active_downloads.lock().await;

    if let Some(mut child) = downloads.remove(&download_id) {
        let _ = child.kill().await;
        Ok(())
    } else {
        bail!("No active download found with ID: {download_id}")
    }
}

// ---------------------------------------------------------------------------
// Update
// ---------------------------------------------------------------------------

/// Run `yt-dlp -U` to self-update the bundled yt-dlp executable.
pub async fn update_ytdlp_payload(
    app_handle: &tauri::AppHandle,
) -> anyhow::Result<YtdlpUpdateResult> {
    let ytdlp_path = resolve_tool_path(
        app_handle,
        if cfg!(target_os = "windows") { "yt-dlp.exe" } else { "yt-dlp" },
    );

    // Get current version before update
    let old_version = run_tool_version(&ytdlp_path, "--version").await.ok();

    let mut cmd = TokioCommand::new(&ytdlp_path);
    cmd.arg("-U");
    #[cfg(target_os = "windows")]
    {
        cmd.creation_flags(0x08000000);
    }
    cmd.kill_on_drop(true);

    let output = tokio::time::timeout(std::time::Duration::from_secs(120), cmd.output())
        .await
        .context("yt-dlp update timed out after 120 seconds")?
        .context("Failed to run yt-dlp -U")?;

    let stdout = String::from_utf8_lossy(&output.stdout).to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).to_string();
    let combined = format!("{stdout}\n{stderr}").trim().to_string();

    if !output.status.success() {
        let lower = combined.to_ascii_lowercase();
        let message = if lower.contains("access is denied") || lower.contains("permission denied") {
            "Cannot self-update bundled yt-dlp inside a protected installation folder. Update the app or run with write permissions.".into()
        } else if combined.is_empty() {
            "yt-dlp update failed.".into()
        } else {
            combined
        };

        return Ok(YtdlpUpdateResult {
            success: false,
            old_version: old_version.clone(),
            new_version: old_version,
            message,
        });
    }

    // Get new version after update
    let new_version = run_tool_version(&ytdlp_path, "--version").await.ok();

    let already_latest = combined.contains("is up to date")
        || combined.contains("already")
        || old_version == new_version;

    let message = if already_latest {
        format!(
            "yt-dlp is already up to date ({})",
            new_version.as_deref().unwrap_or("unknown")
        )
    } else {
        format!(
            "Updated from {} to {}",
            old_version.as_deref().unwrap_or("unknown"),
            new_version.as_deref().unwrap_or("unknown")
        )
    };

    Ok(YtdlpUpdateResult {
        success: true,
        old_version,
        new_version,
        message,
    })
}

// ---------------------------------------------------------------------------
// Argument building
// ---------------------------------------------------------------------------

/// Build yt-dlp command arguments from download options.
fn build_download_args(
    options: &YtdlpDownloadOptions,
    ffmpeg_dir: Option<&std::path::Path>,
) -> Vec<String> {
    let mut args: Vec<String> = Vec::new();

    // Progress output options
    args.push("--newline".into());
    args.push("--progress".into());
    args.push("--no-color".into());
    args.push("--no-playlist".into());

    // Point yt-dlp to the bundled ffmpeg directory
    if let Some(dir) = ffmpeg_dir {
        args.push("--ffmpeg-location".into());
        args.push(dir.to_string_lossy().into_owned());
    }

    // Output template
    let output_template = format!(
        "{}/{}",
        options.output_folder.trim_end_matches(['/', '\\']),
        options.filename_template
    );
    args.push("-o".into());
    args.push(output_template);

    match options.download_type.as_str() {
        "audio" => {
            args.push("-x".into());
            if let Some(ref audio_fmt) = options.audio_format {
                args.push("--audio-format".into());
                args.push(audio_fmt.clone());
            }
        }
        _ => {
            // Video mode
            let container = options.video_format.as_deref();
            let format_selector = build_video_format_selector(
                options.video_quality.as_deref(),
                container,
            );
            args.push("-f".into());
            args.push(format_selector);

            if let Some(ref vfmt) = options.video_format {
                match vfmt.as_str() {
                    "mp4" | "mkv" | "webm" => {
                        args.push("--merge-output-format".into());
                        args.push(vfmt.clone());
                    }
                    _ => {}
                }

                // For MP4: re-encode audio to AAC to avoid Opus-in-MP4
                // which most players (Windows Media Player) can't handle.
                // Video stream is copied as-is (no re-encoding).
                if vfmt == "mp4" {
                    args.push("--postprocessor-args".into());
                    args.push("ffmpeg:-c:v copy -c:a aac -b:a 192k".into());
                }
            }
        }
    }

    // URL must be the last argument after `--`
    args.push("--".into());
    args.push(options.url.clone());

    args
}

/// Validate filename template, quality, and container options against unsafe inputs.
fn validate_download_options(options: &YtdlpDownloadOptions) -> anyhow::Result<()> {
    let template = options.filename_template.trim();
    if template.is_empty() {
        bail!("Filename template cannot be empty.");
    }
    if template.starts_with('-')
        || template.contains("..")
        || template.contains('/')
        || template.contains('\\')
        || template.contains('\0')
    {
        bail!("Filename template contains invalid path characters.");
    }

    if let Some(ref quality) = options.video_quality {
        let q = quality.trim();
        if q != "best" && (q.is_empty() || !q.chars().all(|c| c.is_ascii_digit())) {
            bail!("Invalid video quality selector: {q}");
        }
    }

    if let Some(ref vfmt) = options.video_format {
        if !matches!(vfmt.as_str(), "mp4" | "mkv" | "webm") {
            bail!("Unsupported video format: {vfmt}");
        }
    }

    if let Some(ref afmt) = options.audio_format {
        if !matches!(afmt.as_str(), "mp3" | "m4a" | "opus" | "flac" | "wav" | "aac") {
            bail!("Unsupported audio format: {afmt}");
        }
    }

    Ok(())
}

/// Build the -f format selector based on quality and container preferences.
fn build_video_format_selector(quality: Option<&str>, container: Option<&str>) -> String {
    let is_mp4 = container == Some("mp4");

    match (quality, is_mp4) {
        // MP4 container: prefer h264 video + m4a (AAC) audio for best compatibility
        (Some("best") | None, true) => {
            "bestvideo[vcodec^=avc1]+bestaudio[ext=m4a]/bestvideo[ext=mp4]+bestaudio[ext=m4a]/bestvideo+bestaudio/best".into()
        }
        (Some(height), true) => {
            format!(
                "bestvideo[height<={height}][vcodec^=avc1]+bestaudio[ext=m4a]/bestvideo[height<={height}]+bestaudio[ext=m4a]/bestvideo[height<={height}]+bestaudio/best[height<={height}]/best"
            )
        }
        // Non-MP4 containers (MKV, WebM): any codec works
        (Some("best") | None, false) => "bestvideo+bestaudio/best".into(),
        (Some(height), false) => {
            format!("bestvideo[height<={height}]+bestaudio/best[height<={height}]/best")
        }
    }
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

/// Validate that the URL looks reasonable (not empty, starts with http/https).
fn validate_url(url: &str) -> anyhow::Result<()> {
    let trimmed = url.trim();
    if trimmed.is_empty() {
        bail!("URL cannot be empty.");
    }
    if !trimmed.starts_with("http://") && !trimmed.starts_with("https://") {
        bail!("URL must start with http:// or https://");
    }
    if trimmed.len() < 10 {
        bail!("URL appears to be too short to be valid.");
    }
    Ok(())
}

/// Validate that the output folder exists and is a directory.
fn validate_output_folder(path: &str) -> anyhow::Result<()> {
    let trimmed = path.trim();
    if trimmed.is_empty() {
        bail!("Output folder cannot be empty. Please select an output folder.");
    }
    let folder = std::path::Path::new(trimmed);
    if !folder.exists() {
        bail!("Output folder does not exist: {}", folder.display());
    }
    if !folder.is_dir() {
        bail!("Output path is not a directory: {}", folder.display());
    }
    Ok(())
}

// ---------------------------------------------------------------------------
// Progress events
// ---------------------------------------------------------------------------

/// Emit a progress event to the frontend.
fn emit_ytdlp_progress(
    app_handle: &tauri::AppHandle,
    window_label: &str,
    download_id: &str,
    status: &str,
    progress_percent: f64,
    speed: Option<&str>,
    eta: Option<&str>,
    downloaded_size: Option<&str>,
    total_size: Option<&str>,
    message: &str,
) -> anyhow::Result<()> {
    let payload = YtdlpProgressPayload {
        download_id: download_id.into(),
        status: status.into(),
        progress_percent,
        speed: speed.map(ToOwned::to_owned),
        eta: eta.map(ToOwned::to_owned),
        downloaded_size: downloaded_size.map(ToOwned::to_owned),
        total_size: total_size.map(ToOwned::to_owned),
        message: message.into(),
    };

    app_handle
        .emit_to(window_label, YTDLP_PROGRESS_EVENT, payload)
        .map_err(|error| anyhow!("Failed to emit ytdlp progress event: {error}"))?;

    Ok(())
}

// ---------------------------------------------------------------------------
// Multi-stream progress tracking
// ---------------------------------------------------------------------------

#[derive(Debug, PartialEq)]
struct ParsedProgressLine {
    percent: f64,
    speed: Option<String>,
    eta: Option<String>,
    total: Option<String>,
    message: Option<String>,
}

struct DownloadProgressTracker {
    expected_streams: usize,
    current_stream: usize,
    max_percent: f64,
    in_postprocess: bool,
}

impl DownloadProgressTracker {
    fn new(expected_streams: usize) -> Self {
        Self {
            expected_streams: expected_streams.max(1),
            current_stream: 0,
            max_percent: 0.0,
            in_postprocess: false,
        }
    }

    fn map_stream_percent(&mut self, raw_percent: f64) -> f64 {
        if self.in_postprocess {
            return self.max_percent;
        }
        let clamped = raw_percent.clamp(0.0, 100.0);
        if self.current_stream == 0 {
            self.current_stream = 1;
        }
        let mapped = if self.expected_streams <= 1 {
            clamped * 0.90
        } else {
            let slice = 90.0 / (self.expected_streams as f64);
            let stream_idx = (self.current_stream - 1).min(self.expected_streams - 1);
            (stream_idx as f64) * slice + (clamped / 100.0) * slice
        };
        self.max_percent = self.max_percent.max(mapped).min(95.0);
        self.max_percent
    }

    fn process_line(
        &mut self,
        line: &str,
        full_re: &Regex,
        simple_re: &Regex,
    ) -> Option<ParsedProgressLine> {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            return None;
        }

        if trimmed.starts_with("[download] Destination:") {
            self.current_stream += 1;
            let label = if self.expected_streams > 1 {
                let stream_num = self.current_stream.min(self.expected_streams);
                format!(
                    "Downloading stream {stream_num}/{}...",
                    self.expected_streams
                )
            } else {
                "Downloading media...".to_string()
            };
            return Some(ParsedProgressLine {
                percent: self.max_percent,
                speed: None,
                eta: None,
                total: None,
                message: Some(label),
            });
        }

        if trimmed.starts_with("[Merger]")
            || trimmed.starts_with("[VideoRemuxer]")
            || trimmed.starts_with("[Fixup")
        {
            self.in_postprocess = true;
            self.max_percent = self.max_percent.max(95.0);
            return Some(ParsedProgressLine {
                percent: self.max_percent,
                speed: None,
                eta: None,
                total: None,
                message: Some("Merging video and audio with ffmpeg...".to_string()),
            });
        }

        if trimmed.starts_with("[ExtractAudio]")
            || trimmed.starts_with("[VideoConvertor]")
            || trimmed.starts_with("[ffmpeg]")
        {
            self.in_postprocess = true;
            self.max_percent = self.max_percent.max(95.0);
            return Some(ParsedProgressLine {
                percent: self.max_percent,
                speed: None,
                eta: None,
                total: None,
                message: Some("Converting media with ffmpeg...".to_string()),
            });
        }

        if let Some(caps) = full_re.captures(line) {
            let raw_percent: f64 = caps[1].parse().unwrap_or(0.0);
            let percent = self.map_stream_percent(raw_percent);
            return Some(ParsedProgressLine {
                percent,
                total: Some(caps[2].to_string()),
                speed: Some(caps[3].to_string()),
                eta: Some(caps[4].to_string()),
                message: None,
            });
        }

        if let Some(caps) = simple_re.captures(line) {
            let raw_percent: f64 = caps[1].parse().unwrap_or(0.0);
            let percent = self.map_stream_percent(raw_percent);
            return Some(ParsedProgressLine {
                percent,
                total: Some(caps[2].to_string()),
                speed: None,
                eta: None,
                message: None,
            });
        }

        Some(ParsedProgressLine {
            percent: -1.0,
            speed: None,
            eta: None,
            total: None,
            message: None,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use uuid::Uuid;

    fn progress_regexes() -> (Regex, Regex) {
        let full = Regex::new(
            r"\[download\]\s+(\d+\.?\d*)%\s+of\s+~?\s*(\S+)\s+at\s+(\S+)\s+ETA\s+(\S+)",
        )
        .expect("full regex valid");
        let simple = Regex::new(r"\[download\]\s+(\d+\.?\d*)%\s+of\s+~?\s*(\S+)")
            .expect("simple regex valid");
        (full, simple)
    }

    #[test]
    fn candidate_tool_dirs_prioritizes_resource_then_exe_then_dev() {
        let res_dir = PathBuf::from("C:/res");
        let exe_dir = PathBuf::from("C:/exe");
        let dirs = candidate_tool_dirs_from(Some(res_dir.clone()), Some(exe_dir.clone()));

        assert_eq!(dirs[0], res_dir.join(TOOLS_SUBDIR));
        assert_eq!(dirs[1], exe_dir.join(TOOLS_SUBDIR));
        assert_eq!(dirs[2], exe_dir);
        #[cfg(debug_assertions)]
        assert_eq!(
            dirs[3],
            PathBuf::from(env!("CARGO_MANIFEST_DIR")).join(TOOLS_SUBDIR)
        );
    }

    #[test]
    fn resolve_tool_and_ffmpeg_checks_is_file_across_candidates() {
        let root = std::env::temp_dir().join(format!("forion-ytdlp-res-{}", Uuid::new_v4()));
        let first_dir = root.join("empty");
        let exe_dir = root.join("portable");
        fs::create_dir_all(&first_dir).expect("first dir created");
        fs::create_dir_all(&exe_dir).expect("exe dir created");

        let ytdlp_file = exe_dir.join("yt-dlp.exe");
        let ffmpeg_file = exe_dir.join("ffmpeg.exe");
        fs::write(&ytdlp_file, b"stub").expect("yt-dlp stub written");
        fs::write(&ffmpeg_file, b"stub").expect("ffmpeg stub written");

        let dirs = vec![first_dir, exe_dir.clone()];
        assert_eq!(resolve_tool_in_dirs(&dirs, "yt-dlp.exe"), ytdlp_file);
        assert_eq!(
            resolve_ffmpeg_dir_in_dirs(&dirs, "ffmpeg.exe"),
            Some(exe_dir)
        );
        assert_eq!(
            resolve_tool_in_dirs(&dirs, "missing-tool.exe"),
            PathBuf::from("missing-tool.exe")
        );

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn multi_stream_progress_is_monotonic_across_video_audio_and_merge() {
        let (full_re, simple_re) = progress_regexes();
        let mut tracker = DownloadProgressTracker::new(2);

        let d1 = tracker
            .process_line("[download] Destination: video.f137.mp4", &full_re, &simple_re)
            .expect("destination emits");
        assert_eq!(d1.percent, 0.0);
        assert_eq!(d1.message.as_deref(), Some("Downloading stream 1/2..."));

        let p1 = tracker
            .process_line(
                "[download]  50.0% of   10.00MiB at    2.00MiB/s ETA 00:02",
                &full_re,
                &simple_re,
            )
            .expect("stream 1 progress emits");
        assert!((p1.percent - 22.5).abs() < 0.01);

        let p1_done = tracker
            .process_line("[download] 100% of   10.00MiB in 00:05", &full_re, &simple_re)
            .expect("stream 1 completion emits");
        assert!((p1_done.percent - 45.0).abs() < 0.01);

        let d2 = tracker
            .process_line("[download] Destination: audio.f140.m4a", &full_re, &simple_re)
            .expect("second destination emits");
        assert_eq!(d2.percent, p1_done.percent);
        assert_eq!(d2.message.as_deref(), Some("Downloading stream 2/2..."));

        let p2_start = tracker
            .process_line(
                "[download]   0.0% of    2.00MiB at    1.00MiB/s ETA 00:02",
                &full_re,
                &simple_re,
            )
            .expect("stream 2 start emits");
        assert!(p2_start.percent >= p1_done.percent);

        let p2_half = tracker
            .process_line(
                "[download]  50.0% of    2.00MiB at    1.00MiB/s ETA 00:01",
                &full_re,
                &simple_re,
            )
            .expect("stream 2 half emits");
        assert!((p2_half.percent - 67.5).abs() < 0.01);

        let merge = tracker
            .process_line(
                "[Merger] Merging formats into \"output.mp4\"",
                &full_re,
                &simple_re,
            )
            .expect("merger phase emits");
        assert_eq!(merge.percent, 95.0);
        assert_eq!(
            merge.message.as_deref(),
            Some("Merging video and audio with ffmpeg...")
        );
    }
}
