use std::fs;
use std::io::Cursor;
use std::path::Path;

use anyhow::{anyhow, Context};
use base64::{engine::general_purpose::STANDARD, Engine};
use image::{DynamicImage, ImageFormat, RgbaImage};

const MAX_SVG_RASTER_SIDE: u32 = 2048;

pub fn decode_svg(path: &Path) -> anyhow::Result<DynamicImage> {
    let data = fs::read(path).with_context(|| format!("Failed to read SVG {}.", path.display()))?;
    let tree = usvg::Tree::from_data(&data, &usvg::Options::default())
        .with_context(|| format!("Failed to parse SVG {}.", path.display()))?;
    let source_size = tree.size();
    let longest = source_size.width().max(source_size.height());
    let scale = if longest > MAX_SVG_RASTER_SIDE as f32 {
        MAX_SVG_RASTER_SIDE as f32 / longest
    } else {
        1.0
    };
    let width = (source_size.width() * scale).round().max(1.0) as u32;
    let height = (source_size.height() * scale).round().max(1.0) as u32;
    let mut pixmap = resvg::tiny_skia::Pixmap::new(width, height)
        .ok_or_else(|| anyhow!("SVG raster target is too large."))?;
    let transform = resvg::tiny_skia::Transform::from_scale(scale, scale);

    resvg::render(&tree, transform, &mut pixmap.as_mut());
    let image = RgbaImage::from_raw(width, height, pixmap.take())
        .ok_or_else(|| anyhow!("Failed to create raster image from SVG pixels."))?;
    Ok(DynamicImage::ImageRgba8(image))
}

pub fn save_svg_wrapper(image: &DynamicImage, output_path: &Path) -> anyhow::Result<()> {
    let mut png = Cursor::new(Vec::new());
    image
        .write_to(&mut png, ImageFormat::Png)
        .context("Failed to create embedded PNG for SVG wrapper.")?;
    let data_uri = STANDARD.encode(png.into_inner());
    let document = build_svg_wrapper(image.width(), image.height(), &data_uri);

    fs::write(output_path, document)
        .with_context(|| format!("Failed to write SVG wrapper {}.", output_path.display()))
}

fn build_svg_wrapper(width: u32, height: u32, encoded_png: &str) -> String {
    format!(
        r#"<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" viewBox="0 0 {width} {height}"><image width="{width}" height="{height}" href="data:image/png;base64,{encoded_png}"/></svg>"#
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn wrapper_contains_dimensions_and_png_data_uri() {
        let svg = build_svg_wrapper(320, 200, "abc123");
        assert!(svg.contains(r#"viewBox="0 0 320 200""#));
        assert!(svg.contains("data:image/png;base64,abc123"));
    }

    #[test]
    fn svg_input_is_rasterized_and_limited_to_2048_pixels() {
        let path =
            std::env::temp_dir().join(format!("forion-svg-test-{}.svg", uuid::Uuid::new_v4()));
        fs::write(
            &path,
            r#"<svg xmlns="http://www.w3.org/2000/svg" width="4096" height="1024"><rect width="4096" height="1024" fill="red"/></svg>"#,
        )
        .expect("SVG fixture should be written");

        let image = decode_svg(&path).expect("SVG should rasterize");
        assert_eq!(image.width(), 2048);
        assert_eq!(image.height(), 512);
        fs::remove_file(path).expect("SVG fixture should be removed");
    }
}
