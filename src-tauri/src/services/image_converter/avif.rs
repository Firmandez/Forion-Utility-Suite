use std::path::{Path, PathBuf};
use std::process::Command;

use anyhow::{bail, Context};
use image::{DynamicImage, ImageReader};
use tauri::Manager;
use uuid::Uuid;

const FFMPEG_TOOLS_SUBDIR: &str = "resources/tools/yt-dlp";

pub fn decode_avif(
    app_handle: &tauri::AppHandle,
    input_path: &Path,
) -> anyhow::Result<DynamicImage> {
    let output_path = temporary_png_path();
    let tool = resolve_ffmpeg_path(app_handle);
    let mut command = Command::new(&tool);
    command.args(build_decode_args(input_path, &output_path));
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x08000000);
    }

    let output = command.output().with_context(|| {
        format!(
            "Failed to start {} for AVIF input decoding.",
            tool.display()
        )
    })?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        let _ = std::fs::remove_file(&output_path);
        bail!("Failed to decode AVIF input: {}", stderr.trim());
    }

    let image = ImageReader::open(&output_path)
        .context("Failed to open temporary PNG produced from AVIF input.")?
        .decode()
        .context("Failed to decode temporary PNG produced from AVIF input.");
    let _ = std::fs::remove_file(output_path);
    image
}

fn build_decode_args(input_path: &Path, output_path: &Path) -> Vec<String> {
    vec![
        "-hide_banner".into(),
        "-loglevel".into(),
        "error".into(),
        "-y".into(),
        "-i".into(),
        input_path.to_string_lossy().into_owned(),
        "-frames:v".into(),
        "1".into(),
        output_path.to_string_lossy().into_owned(),
    ]
}

fn resolve_ffmpeg_path(app_handle: &tauri::AppHandle) -> PathBuf {
    let tool_name = if cfg!(target_os = "windows") {
        "ffmpeg.exe"
    } else {
        "ffmpeg"
    };
    if let Ok(resource_dir) = app_handle.path().resource_dir() {
        let bundled = resource_dir.join(FFMPEG_TOOLS_SUBDIR).join(tool_name);
        if bundled.exists() {
            return bundled;
        }
    }
    PathBuf::from(tool_name)
}

fn temporary_png_path() -> PathBuf {
    std::env::temp_dir().join(format!("forion-avif-input-{}.png", Uuid::new_v4()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ffmpeg_arguments_decode_only_the_first_avif_image() {
        assert_eq!(
            build_decode_args(Path::new("input.avif"), Path::new("output.png")),
            [
                "-hide_banner",
                "-loglevel",
                "error",
                "-y",
                "-i",
                "input.avif",
                "-frames:v",
                "1",
                "output.png",
            ]
        );
    }
}
