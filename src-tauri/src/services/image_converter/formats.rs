use std::path::Path;

use image::ImageFormat;

use crate::models::ImageOutputFormatPayload;

pub const SUPPORTED_INPUT_LABEL: &str =
    "JPG, PNG, WebP, AVIF, BMP, TIFF, ICO, TGA, QOI, PNM, SVG, HEIC, and HEIF";

impl ImageOutputFormatPayload {
    pub fn extension(&self) -> &'static str {
        match self {
            Self::Jpg => "jpg",
            Self::Png => "png",
            Self::Webp => "webp",
            Self::Avif => "avif",
            Self::Bmp => "bmp",
            Self::Tiff => "tiff",
            Self::Ico => "ico",
            Self::Tga => "tga",
            Self::Qoi => "qoi",
            Self::Pnm => "pnm",
            Self::Svg => "svg",
            Self::Heic => "heic",
            Self::Heif => "heif",
        }
    }

    pub fn image_format(&self) -> Option<ImageFormat> {
        match self {
            Self::Jpg => Some(ImageFormat::Jpeg),
            Self::Png => Some(ImageFormat::Png),
            Self::Webp => Some(ImageFormat::WebP),
            Self::Avif => Some(ImageFormat::Avif),
            Self::Bmp => Some(ImageFormat::Bmp),
            Self::Tiff => Some(ImageFormat::Tiff),
            Self::Ico => Some(ImageFormat::Ico),
            Self::Tga => Some(ImageFormat::Tga),
            Self::Qoi => Some(ImageFormat::Qoi),
            Self::Pnm => Some(ImageFormat::Pnm),
            Self::Svg | Self::Heic | Self::Heif => None,
        }
    }

    pub fn uses_quality(&self) -> bool {
        matches!(self, Self::Jpg | Self::Avif | Self::Heic | Self::Heif)
    }

    pub fn is_available(&self) -> bool {
        !matches!(self, Self::Heic | Self::Heif)
    }
}

pub fn normalize_image_extension(path: &Path) -> Option<&'static str> {
    let extension = path.extension()?.to_str()?.to_ascii_lowercase();

    match extension.as_str() {
        "jpg" | "jpeg" | "jfif" => Some("jpg"),
        "png" => Some("png"),
        "webp" => Some("webp"),
        "avif" => Some("avif"),
        "bmp" => Some("bmp"),
        "tif" | "tiff" => Some("tiff"),
        "ico" => Some("ico"),
        "tga" => Some("tga"),
        "qoi" => Some("qoi"),
        "pnm" | "pbm" | "pgm" | "ppm" | "pam" => Some("pnm"),
        "svg" => Some("svg"),
        "heic" => Some("heic"),
        "heif" | "hif" => Some("heif"),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn recognizes_all_supported_aliases_without_gif() {
        for path in [
            "photo.jpeg",
            "photo.jfif",
            "scan.tif",
            "portable.ppm",
            "vector.svg",
            "phone.heic",
            "phone.hif",
        ] {
            assert!(
                normalize_image_extension(Path::new(path)).is_some(),
                "{path}"
            );
        }

        assert_eq!(normalize_image_extension(Path::new("animation.gif")), None);
    }

    #[test]
    fn resolves_canonical_output_extensions() {
        assert_eq!(ImageOutputFormatPayload::Jpg.extension(), "jpg");
        assert_eq!(ImageOutputFormatPayload::Tiff.extension(), "tiff");
        assert_eq!(ImageOutputFormatPayload::Svg.extension(), "svg");
    }
}
