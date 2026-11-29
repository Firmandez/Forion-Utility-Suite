use std::fs;
use std::path::{Path, PathBuf};

use anyhow::{bail, Context};
use tauri::Manager;

use crate::models::{
    ConvertImagesOptionsPayload, ImageConversionFileResultPayload, ImageConversionResponsePayload,
    ImageResizeOptionsPayload,
};

use super::super::file_io::map_file_io_error;
use super::super::progress::{emit_image_conversion_progress, ImageConversionProgressUpdate};
use super::decoder::decode_image;
use super::encoder::save_converted_image;
use super::exif::{preserve_exif_if_present, read_exif_orientation, strip_metadata_lossless};
use super::paths::{build_clean_output_path, build_output_path, get_base_name};
use super::raster::{apply_exif_orientation, apply_resize};

pub async fn convert_images_payload(
    window: tauri::Window,
    options: ConvertImagesOptionsPayload,
) -> anyhow::Result<ImageConversionResponsePayload> {
    let app_handle = window.app_handle().clone();
    let window_label = window.label().to_string();

    tokio::task::spawn_blocking(move || {
        validate_convert_options(&options)?;
        let output_folder = prepare_output_folder(&options.output_folder_path)?;
        let total_files = options.input_paths.len();
        let mut results = Vec::with_capacity(total_files);
        let mut success_count = 0_usize;
        let mut failed_count = 0_usize;

        emit_image_conversion_progress(
            &app_handle,
            &window_label,
            ImageConversionProgressUpdate {
                current_file_path: "",
                current_file_name: "Batch queue",
                processed_files: 0,
                total_files,
                success_count,
                failed_count,
                status: "Preparing image conversion batch",
            },
        )?;

        for (index, input_path) in options.input_paths.iter().enumerate() {
            let current_file_name = get_base_name(input_path);
            let start_status = format!(
                "Converting {current_file_name} ({}/{total_files})",
                index + 1
            );
            emit_image_conversion_progress(
                &app_handle,
                &window_label,
                ImageConversionProgressUpdate {
                    current_file_path: input_path,
                    current_file_name: &current_file_name,
                    processed_files: index,
                    total_files,
                    success_count,
                    failed_count,
                    status: &start_status,
                },
            )?;

            let conversion_result =
                convert_single_image(&app_handle, input_path, &output_folder, &options);
            let (result_row, end_status) = match conversion_result {
                Ok(output_path) => {
                    success_count += 1;
                    (
                        ImageConversionFileResultPayload {
                            input_path: input_path.clone(),
                            output_path: Some(output_path.to_string_lossy().into_owned()),
                            status: "success".into(),
                            error_message: None,
                        },
                        format!("Converted {current_file_name}"),
                    )
                }
                Err(error) => {
                    failed_count += 1;
                    (
                        ImageConversionFileResultPayload {
                            input_path: input_path.clone(),
                            output_path: None,
                            status: "failed".into(),
                            error_message: Some(error.to_string()),
                        },
                        format!("Failed {current_file_name}"),
                    )
                }
            };
            results.push(result_row);

            emit_image_conversion_progress(
                &app_handle,
                &window_label,
                ImageConversionProgressUpdate {
                    current_file_path: input_path,
                    current_file_name: &current_file_name,
                    processed_files: index + 1,
                    total_files,
                    success_count,
                    failed_count,
                    status: &end_status,
                },
            )?;
        }

        Ok(ImageConversionResponsePayload {
            output_folder_path: options.output_folder_path,
            total_files,
            success_count,
            failed_count,
            results,
        })
    })
    .await
    .context("Image conversion worker panicked before completing.")?
}

fn convert_single_image(
    app_handle: &tauri::AppHandle,
    input_path: &str,
    output_folder: &Path,
    options: &ConvertImagesOptionsPayload,
) -> anyhow::Result<PathBuf> {
    let source_path = PathBuf::from(input_path);
    let metadata = fs::metadata(&source_path)
        .map_err(|error| map_file_io_error(error, &source_path, "read metadata for"))?;
    if !metadata.is_file() {
        bail!("Selected path is not a file: {}", source_path.display());
    }

    if options.strip_only == Some(true) {
        let output_path = build_clean_output_path(output_folder, &source_path)?;
        strip_metadata_lossless(&source_path, &output_path)?;
        return Ok(output_path);
    }

    let orientation = read_exif_orientation(&source_path);
    let decoded = decode_image(app_handle, &source_path)?;
    let oriented = apply_exif_orientation(decoded, orientation);
    let resized = apply_resize(oriented, &options.resize);
    let output_path = build_output_path(output_folder, &source_path, &options.output_format)?;
    save_converted_image(
        app_handle,
        &resized,
        &output_path,
        &options.output_format,
        options.quality,
        options.compress,
    )?;

    if options.strip_metadata == Some(false)
        && !options.resize.enabled
        && matches!(orientation, None | Some(1))
    {
        let _ = preserve_exif_if_present(&source_path, &output_path);
    }

    Ok(output_path)
}

fn prepare_output_folder(path: &str) -> anyhow::Result<PathBuf> {
    let output_folder = PathBuf::from(path);
    if output_folder.exists() {
        if !output_folder.is_dir() {
            bail!(
                "Output target is not a directory: {}",
                output_folder.display()
            );
        }
    } else {
        fs::create_dir_all(&output_folder)
            .map_err(|error| map_file_io_error(error, &output_folder, "create output folder"))?;
    }
    Ok(output_folder)
}

fn validate_convert_options(options: &ConvertImagesOptionsPayload) -> anyhow::Result<()> {
    if options.input_paths.is_empty() {
        bail!("Select at least one image before starting conversion.");
    }
    if options.output_folder_path.trim().is_empty() {
        bail!("Choose an output folder before starting conversion.");
    }
    if options.strip_only == Some(true) {
        return Ok(());
    }
    if !options.output_format.is_available() {
        bail!("HEIC and HEIF encoding/output is not supported.");
    }
    if options.output_format.uses_quality() {
        if let Some(quality) = options.quality {
            if !(1..=100).contains(&quality) {
                bail!("Image quality must be between 1 and 100.");
            }
        }
    }
    validate_resize(&options.resize)
}

fn validate_resize(resize: &ImageResizeOptionsPayload) -> anyhow::Result<()> {
    if resize.enabled {
        if resize.width.is_none() && resize.height.is_none() {
            bail!("Resize is enabled, but width and height are both empty.");
        }
        if matches!(resize.width, Some(0)) || matches!(resize.height, Some(0)) {
            bail!("Resize width and height must be greater than 0.");
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::ImageOutputFormatPayload;

    #[test]
    fn validation_rejects_empty_resize_dimensions() {
        let options = ConvertImagesOptionsPayload {
            input_paths: vec!["C:\\temp\\sample.png".into()],
            output_folder_path: "C:\\temp\\exports".into(),
            output_format: ImageOutputFormatPayload::Jpg,
            quality: Some(85),
            resize: ImageResizeOptionsPayload {
                enabled: true,
                width: None,
                height: None,
            },
            compress: true,
            strip_metadata: Some(true),
            strip_only: None,
        };
        assert!(validate_convert_options(&options)
            .expect_err("validation should fail")
            .to_string()
            .contains("width and height are both empty"));
    }

    #[test]
    fn normal_conversion_applies_exif_orientation_6_to_upright_dimensions() {
        use image::DynamicImage;
        use img_parts::jpeg::{markers, Jpeg, JpegSegment};

        let dir = std::env::temp_dir().join(format!("forion-orient-conv-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&dir).expect("temp dir should be created");
        let base_path = dir.join("base.jpg");
        let src_path = dir.join("orient6.jpg");
        let out_path = dir.join("upright.png");

        DynamicImage::new_rgb8(16, 8)
            .save_with_format(&base_path, image::ImageFormat::Jpeg)
            .expect("base jpeg should encode");
        let mut jpeg =
            Jpeg::from_bytes(fs::read(&base_path).expect("readable").into()).expect("parses");
        jpeg.segments_mut().insert(
            0,
            JpegSegment::new_with_contents(
                markers::APP1,
                super::super::exif::tests::build_synthetic_exif_app1_with_orientation(6).into(),
            ),
        );
        let mut src_bytes = Vec::new();
        jpeg.encoder().write_to(&mut src_bytes).expect("writes src");
        fs::write(&src_path, src_bytes).expect("writes file");

        let orientation = read_exif_orientation(&src_path);
        assert_eq!(orientation, Some(6));
        let decoded = image::open(&src_path).expect("source decodes");
        assert_eq!((decoded.width(), decoded.height()), (16, 8));

        let oriented = apply_exif_orientation(decoded, orientation);
        let resized = apply_resize(
            oriented,
            &ImageResizeOptionsPayload {
                enabled: false,
                width: None,
                height: None,
            },
        );
        resized
            .save_with_format(&out_path, image::ImageFormat::Png)
            .expect("output png should save");

        let final_img = image::open(&out_path).expect("output decodes");
        assert_eq!((final_img.width(), final_img.height()), (8, 16));

        let _ = fs::remove_dir_all(&dir);
    }
}
