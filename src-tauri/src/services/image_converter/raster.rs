use image::{imageops::FilterType, DynamicImage, Rgb, RgbImage};

use crate::models::ImageResizeOptionsPayload;

/// Normalizes pixels to upright display coordinates according to EXIF Orientation tags 1..=8.
pub fn apply_exif_orientation(image: DynamicImage, orientation: Option<u32>) -> DynamicImage {
    match orientation {
        Some(2) => image.fliph(),
        Some(3) => image.rotate180(),
        Some(4) => image.flipv(),
        Some(5) => image.rotate90().fliph(),
        Some(6) => image.rotate90(),
        Some(7) => image.rotate270().fliph(),
        Some(8) => image.rotate270(),
        _ => image,
    }
}

pub fn apply_resize(image: DynamicImage, resize: &ImageResizeOptionsPayload) -> DynamicImage {
    if !resize.enabled {
        return image;
    }

    let Some((target_width, target_height)) =
        calculate_resize_dimensions(image.width(), image.height(), resize.width, resize.height)
    else {
        return image;
    };

    if target_width == image.width() && target_height == image.height() {
        return image;
    }

    image.resize(target_width, target_height, FilterType::Lanczos3)
}

pub fn calculate_resize_dimensions(
    current_width: u32,
    current_height: u32,
    requested_width: Option<u32>,
    requested_height: Option<u32>,
) -> Option<(u32, u32)> {
    match (requested_width, requested_height) {
        (None, None) => None,
        (Some(width), None) => Some((
            width.max(1),
            ((current_height as f64 * width as f64) / current_width as f64).round() as u32,
        )),
        (None, Some(height)) => Some((
            ((current_width as f64 * height as f64) / current_height as f64).round() as u32,
            height.max(1),
        )),
        (Some(width), Some(height)) => {
            let scale =
                (width as f64 / current_width as f64).min(height as f64 / current_height as f64);
            Some((
                ((current_width as f64 * scale).round() as u32).max(1),
                ((current_height as f64 * scale).round() as u32).max(1),
            ))
        }
    }
}

pub fn flatten_on_white(image: &DynamicImage) -> RgbImage {
    let rgba_image = image.to_rgba8();
    let (width, height) = rgba_image.dimensions();
    let mut rgb_image = RgbImage::new(width, height);

    for (x, y, pixel) in rgba_image.enumerate_pixels() {
        let [red, green, blue, alpha] = pixel.0;
        let alpha_ratio = alpha as f32 / 255.0;
        let blend = |value: u8| -> u8 {
            ((value as f32 * alpha_ratio) + (255.0 * (1.0 - alpha_ratio))).round() as u8
        };
        rgb_image.put_pixel(x, y, Rgb([blend(red), blend(green), blend(blue)]));
    }

    rgb_image
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dimensions_from_width_preserve_aspect_ratio() {
        assert_eq!(
            calculate_resize_dimensions(2400, 1600, Some(1200), None),
            Some((1200, 800))
        );
    }

    #[test]
    fn bounding_box_uses_fit_strategy() {
        assert_eq!(
            calculate_resize_dimensions(2400, 1600, Some(1000), Some(1000)),
            Some((1000, 667))
        );
    }
}
