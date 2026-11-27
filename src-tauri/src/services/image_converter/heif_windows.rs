use std::ffi::{OsStr, OsString};
use std::path::{Path, PathBuf};
use std::process::Command;

use anyhow::{bail, Context};
use image::{DynamicImage, ImageReader};
use tauri::Manager;
use uuid::Uuid;

const TOOLS_SUBDIR: &str = "resources/tools/libheif";

pub fn decode_heif(
    app_handle: &tauri::AppHandle,
    input_path: &Path,
) -> anyhow::Result<DynamicImage> {
    ensure_windows()?;
    let temp_dir = temporary_work_dir();
    std::fs::create_dir_all(&temp_dir)
        .context("Failed to create temporary folder for HEIC/HEIF decoder.")?;
    let requested_output_path = temp_dir.join("decoded.png");
    let tool = resolve_tool_path(app_handle, decoder_tool_name());
    let result = run_tool(
        &tool,
        &[input_path.as_os_str(), requested_output_path.as_os_str()],
    );

    if let Err(error) = result {
        let _ = std::fs::remove_dir_all(&temp_dir);
        return Err(error);
    }

    let output_path = decoded_output_candidates(&requested_output_path)
        .into_iter()
        .find(|path| path.exists())
        .context("HEIC/HEIF decoder did not produce a PNG output.");
    let image = match output_path {
        Ok(path) => ImageReader::open(&path)
            .context("Failed to open temporary PNG produced by HEIC/HEIF decoder.")
            .and_then(|reader| {
                reader
                    .decode()
                    .context("Failed to decode temporary PNG produced by HEIC/HEIF decoder.")
            }),
        Err(error) => Err(error),
    };
    let _ = std::fs::remove_dir_all(&temp_dir);
    image
}

pub fn encode_heif(
    app_handle: &tauri::AppHandle,
    image: &DynamicImage,
    output_path: &Path,
    quality: u8,
) -> anyhow::Result<()> {
    ensure_windows()?;
    let temp_dir = temporary_work_dir();
    std::fs::create_dir_all(&temp_dir)
        .context("Failed to create temporary folder for HEIC/HEIF encoder.")?;
    let input_path = temp_dir.join("input.png");
    image
        .save_with_format(&input_path, image::ImageFormat::Png)
        .context("Failed to create temporary PNG for HEIC/HEIF encoder.")?;
    let tool = resolve_tool_path(app_handle, encoder_tool_name());
    let args = build_encode_args(&input_path, output_path, quality);
    let result = run_tool(&tool, &args);
    let _ = std::fs::remove_dir_all(&temp_dir);
    result
}

fn ensure_windows() -> anyhow::Result<()> {
    if cfg!(target_os = "windows") {
        Ok(())
    } else {
        bail!("HEIC and HEIF conversion is currently available on Windows only.")
    }
}

fn decoder_tool_name() -> &'static str {
    if cfg!(target_os = "windows") {
        "heif-dec.exe"
    } else {
        "heif-dec"
    }
}

fn encoder_tool_name() -> &'static str {
    if cfg!(target_os = "windows") {
        "heif-enc.exe"
    } else {
        "heif-enc"
    }
}

fn resolve_tool_path(app_handle: &tauri::AppHandle, tool_name: &str) -> PathBuf {
    if let Ok(resource_dir) = app_handle.path().resource_dir() {
        let bundled = resource_dir.join(TOOLS_SUBDIR).join(tool_name);
        if bundled.exists() {
            return bundled;
        }
    }

    if let Ok(exe_path) = std::env::current_exe() {
        if let Some(exe_dir) = exe_path.parent() {
            let candidate = exe_dir.join(TOOLS_SUBDIR).join(tool_name);
            if candidate.exists() {
                return candidate;
            }
        }
    }

    let dev_candidate = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join(TOOLS_SUBDIR)
        .join(tool_name);
    if dev_candidate.exists() {
        return dev_candidate;
    }

    PathBuf::from(tool_name)
}

fn build_encode_args(input_path: &Path, output_path: &Path, quality: u8) -> Vec<OsString> {
    vec![
        OsString::from("-q"),
        OsString::from(quality.to_string()),
        OsString::from("-o"),
        output_path.as_os_str().to_owned(),
        input_path.as_os_str().to_owned(),
    ]
}

fn run_tool<T: AsRef<OsStr>>(tool: &Path, args: &[T]) -> anyhow::Result<()> {
    let mut command = Command::new(tool);
    command.args(args);
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x08000000);
    }
    let output = command.output().with_context(|| {
        format!(
            "Failed to start {}. Install or bundle libheif command-line tools.",
            tool.display()
        )
    })?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        bail!(
            "{} failed: {}",
            tool.display(),
            stderr.trim().if_empty("unknown encoder error")
        );
    }
    Ok(())
}

fn temporary_work_dir() -> PathBuf {
    std::env::temp_dir().join(format!("forion-heif-{}", Uuid::new_v4()))
}

#[cfg(test)]
fn temporary_png_path() -> PathBuf {
    std::env::temp_dir().join(format!("forion-image-converter-{}.png", Uuid::new_v4()))
}

fn decoded_output_candidates(requested_path: &Path) -> [PathBuf; 2] {
    let numbered = requested_path.with_file_name(format!(
        "{}-1.png",
        requested_path
            .file_stem()
            .and_then(|value| value.to_str())
            .unwrap_or("forion-image-converter")
    ));
    [requested_path.to_path_buf(), numbered]
}

trait IfEmpty {
    fn if_empty<'a>(&'a self, fallback: &'a str) -> &'a str;
}

impl IfEmpty for str {
    fn if_empty<'a>(&'a self, fallback: &'a str) -> &'a str {
        if self.is_empty() {
            fallback
        } else {
            self
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn uses_expected_libheif_tool_names() {
        assert!(decoder_tool_name().starts_with("heif-dec"));
        assert!(encoder_tool_name().starts_with("heif-enc"));
    }

    #[test]
    fn temporary_files_are_pngs() {
        assert_eq!(
            temporary_png_path()
                .extension()
                .and_then(|value| value.to_str()),
            Some("png")
        );
    }

    #[test]
    fn encoder_arguments_use_explicit_output_option() {
        let args = build_encode_args(Path::new("input.png"), Path::new("output.heic"), 82);
        assert_eq!(
            args,
            ["-q", "82", "-o", "output.heic", "input.png"]
                .into_iter()
                .map(OsString::from)
                .collect::<Vec<_>>()
        );
    }

    #[test]
    fn decoder_accepts_direct_and_numbered_primary_output_names() {
        let candidates = decoded_output_candidates(Path::new("sample.png"));
        assert_eq!(candidates[0], PathBuf::from("sample.png"));
        assert_eq!(candidates[1], PathBuf::from("sample-1.png"));
    }
}
