use std::path::Path;

use anyhow::{anyhow, Context};
use image::{DynamicImage, ImageReader};

use super::avif;
use super::formats::{normalize_image_extension, SUPPORTED_INPUT_LABEL};
use super::{heif_windows, svg};

pub fn decode_image(
    app_handle: &tauri::AppHandle,
    source_path: &Path,
) -> anyhow::Result<DynamicImage> {
    let extension = normalize_image_extension(source_path).ok_or_else(|| {
        anyhow!(
            "Unsupported image extension for {}. Supported extensions: {}.",
            source_path.display(),
            SUPPORTED_INPUT_LABEL
        )
    })?;

    match extension {
        "svg" => svg::decode_svg(source_path),
        "avif" => avif::decode_avif(app_handle, source_path),
        "heic" | "heif" => heif_windows::decode_heif(app_handle, source_path),
        _ => ImageReader::open(source_path)
            .with_context(|| format!("Failed to open {}.", source_path.display()))?
            .with_guessed_format()
            .context("Failed to detect image format from the selected file.")?
            .decode()
            .with_context(|| {
                format!(
                    "Failed to decode image data from {}.",
                    source_path.display()
                )
            }),
    }
}
