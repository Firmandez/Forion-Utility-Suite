use std::fs::File;
use std::io::BufWriter;
use std::path::Path;

use anyhow::Context;
use image::codecs::avif::AvifEncoder;
use image::codecs::jpeg::JpegEncoder;
use image::codecs::png::{CompressionType, FilterType as PngFilterType, PngEncoder};
use image::codecs::webp::WebPEncoder;
use image::{DynamicImage, ImageEncoder};

use crate::models::ImageOutputFormatPayload;

use super::heif_windows;
use super::raster::flatten_on_white;
use super::svg;

const DEFAULT_QUALITY: u8 = 88;

pub fn save_converted_image(
    app_handle: &tauri::AppHandle,
    image: &DynamicImage,
    output_path: &Path,
    output_format: &ImageOutputFormatPayload,
    quality: Option<u8>,
    compress: bool,
) -> anyhow::Result<()> {
    match output_format {
        ImageOutputFormatPayload::Jpg => save_jpeg(image, output_path, quality),
        ImageOutputFormatPayload::Png => save_png(image, output_path, compress),
        ImageOutputFormatPayload::Webp => save_webp(image, output_path),
        ImageOutputFormatPayload::Avif => save_avif(image, output_path, quality),
        ImageOutputFormatPayload::Svg => svg::save_svg_wrapper(image, output_path),
        ImageOutputFormatPayload::Heic | ImageOutputFormatPayload::Heif => {
            heif_windows::encode_heif(app_handle, image, output_path, sanitize_quality(quality))
        }
        ImageOutputFormatPayload::Pnm => DynamicImage::ImageRgb8(flatten_on_white(image))
            .save_with_format(output_path, image::ImageFormat::Pnm)
            .with_context(|| format!("Failed to encode PNM for {}.", output_path.display())),
        _ => image
            .save_with_format(
                output_path,
                output_format
                    .image_format()
                    .expect("standard image output format should map to image crate"),
            )
            .with_context(|| {
                format!(
                    "Failed to encode {} for {}.",
                    output_format.extension().to_uppercase(),
                    output_path.display()
                )
            }),
    }
}

fn save_jpeg(image: &DynamicImage, output_path: &Path, quality: Option<u8>) -> anyhow::Result<()> {
    let file = File::create(output_path)?;
    let mut writer = BufWriter::new(file);
    let mut encoder = JpegEncoder::new_with_quality(&mut writer, sanitize_quality(quality));
    encoder
        .encode_image(&DynamicImage::ImageRgb8(flatten_on_white(image)))
        .with_context(|| format!("Failed to encode JPEG for {}.", output_path.display()))
}

fn save_png(image: &DynamicImage, output_path: &Path, compress: bool) -> anyhow::Result<()> {
    let file = File::create(output_path)?;
    let mut writer = BufWriter::new(file);
    let rgba_image = image.to_rgba8();
    let compression = if compress {
        CompressionType::Best
    } else {
        CompressionType::Fast
    };
    let filter = if compress {
        PngFilterType::Adaptive
    } else {
        PngFilterType::NoFilter
    };

    PngEncoder::new_with_quality(&mut writer, compression, filter)
        .write_image(
            rgba_image.as_raw(),
            rgba_image.width(),
            rgba_image.height(),
            image::ExtendedColorType::Rgba8,
        )
        .with_context(|| format!("Failed to encode PNG for {}.", output_path.display()))
}

fn save_webp(image: &DynamicImage, output_path: &Path) -> anyhow::Result<()> {
    let file = File::create(output_path)?;
    let rgba = image.to_rgba8();
    WebPEncoder::new_lossless(BufWriter::new(file))
        .write_image(
            rgba.as_raw(),
            rgba.width(),
            rgba.height(),
            image::ExtendedColorType::Rgba8,
        )
        .with_context(|| format!("Failed to encode WebP for {}.", output_path.display()))
}

fn save_avif(image: &DynamicImage, output_path: &Path, quality: Option<u8>) -> anyhow::Result<()> {
    let file = File::create(output_path)?;
    let rgba = image.to_rgba8();
    AvifEncoder::new_with_speed_quality(BufWriter::new(file), 6, sanitize_quality(quality))
        .write_image(
            rgba.as_raw(),
            rgba.width(),
            rgba.height(),
            image::ExtendedColorType::Rgba8,
        )
        .with_context(|| format!("Failed to encode AVIF for {}.", output_path.display()))
}

pub fn sanitize_quality(quality: Option<u8>) -> u8 {
    quality.unwrap_or(DEFAULT_QUALITY).clamp(1, 100)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn quality_defaults_and_clamps() {
        assert_eq!(sanitize_quality(None), DEFAULT_QUALITY);
        assert_eq!(sanitize_quality(Some(0)), 1);
        assert_eq!(sanitize_quality(Some(120)), 100);
    }

    #[test]
    fn standard_encoders_create_decodable_files() {
        let directory =
            std::env::temp_dir().join(format!("forion-encoder-tests-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&directory).expect("temporary directory should be created");
        let image = DynamicImage::new_rgba8(4, 3);

        save_jpeg(&image, &directory.join("sample.jpg"), Some(80)).expect("jpeg should encode");
        save_png(&image, &directory.join("sample.png"), true).expect("png should encode");
        save_webp(&image, &directory.join("sample.webp")).expect("webp should encode");
        save_avif(&image, &directory.join("sample.avif"), Some(80)).expect("avif should encode");

        for (name, format) in [
            ("sample.bmp", image::ImageFormat::Bmp),
            ("sample.tiff", image::ImageFormat::Tiff),
            ("sample.ico", image::ImageFormat::Ico),
            ("sample.tga", image::ImageFormat::Tga),
            ("sample.qoi", image::ImageFormat::Qoi),
        ] {
            image
                .save_with_format(directory.join(name), format)
                .unwrap_or_else(|error| panic!("{name} should encode: {error}"));
        }

        DynamicImage::ImageRgb8(flatten_on_white(&image))
            .save_with_format(directory.join("sample.pnm"), image::ImageFormat::Pnm)
            .expect("pnm should encode");

        for name in [
            "sample.jpg",
            "sample.png",
            "sample.webp",
            "sample.bmp",
            "sample.tiff",
            "sample.ico",
            "sample.tga",
            "sample.qoi",
            "sample.pnm",
        ] {
            let decoded = image::ImageReader::open(directory.join(name))
                .unwrap_or_else(|error| panic!("{name} should open: {error}"))
                .with_guessed_format()
                .unwrap_or_else(|error| panic!("{name} format should be detected: {error}"))
                .decode()
                .unwrap_or_else(|error| panic!("{name} should decode: {error}"));
            assert_eq!(decoded.width(), 4, "{name}");
            assert_eq!(decoded.height(), 3, "{name}");
        }

        let avif_bytes = std::fs::read(directory.join("sample.avif")).expect("AVIF should exist");
        assert!(avif_bytes.len() > 12);
        assert_eq!(&avif_bytes[4..8], b"ftyp");

        std::fs::remove_dir_all(directory).expect("temporary directory should be removed");
    }
}
