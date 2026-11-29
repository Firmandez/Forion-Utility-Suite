use std::collections::HashSet;
use std::fs::{self, File};
use std::io::Cursor;
use std::path::Path;

use anyhow::{bail, Context};
use exif::{Context as ExifContext, Exif, In, Reader, Tag, Value};
use img_parts::jpeg::markers;
use img_parts::webp::{CHUNK_EXIF, CHUNK_XMP};
use img_parts::{DynImage, ImageEXIF};

use crate::models::{ImageExifFieldPayload, ImageExifReportPayload};

use super::super::file_io::map_file_io_error;

const MAX_EXIF_FIELDS: usize = 80;
const EXIF_PREFIX: &[u8] = b"Exif\0\0";

enum ExifReadOutcome {
    Found(Exif),
    EmptyContainer,
    UnsupportedFormat,
}

pub async fn inspect_image_exif_payload(path: String) -> anyhow::Result<ImageExifReportPayload> {
    tokio::task::spawn_blocking(move || inspect_image_exif(Path::new(&path)))
        .await
        .context("EXIF inspection worker panicked before completing.")?
}

fn read_exif_from_bytes(bytes: &[u8], path: &Path) -> anyhow::Result<ExifReadOutcome> {
    let reader = Reader::new();
    match reader.read_from_container(&mut Cursor::new(bytes)) {
        Ok(data) => Ok(ExifReadOutcome::Found(data)),
        Err(exif::Error::NotFound(_)) => Ok(ExifReadOutcome::EmptyContainer),
        Err(exif::Error::InvalidFormat(_)) => {
            let parsed = match DynImage::from_bytes(bytes.to_vec().into()) {
                Ok(Some(img)) => img,
                Ok(None) | Err(_) => return Ok(ExifReadOutcome::UnsupportedFormat),
            };

            if let Some(raw_exif) = extract_raw_exif_from_dyn_image(&parsed) {
                match reader.read_raw(raw_exif) {
                    Ok(data) => Ok(ExifReadOutcome::Found(data)),
                    Err(exif::Error::NotFound(_)) => Ok(ExifReadOutcome::EmptyContainer),
                    Err(error) => bail!(
                        "Failed to parse EXIF chunk for {}: {error}",
                        path.display()
                    ),
                }
            } else {
                Ok(ExifReadOutcome::EmptyContainer)
            }
        }
        Err(error) => bail!(
            "Failed to read EXIF metadata for {}: {error}",
            path.display()
        ),
    }
}

fn extract_raw_exif_from_dyn_image(dyn_image: &DynImage) -> Option<Vec<u8>> {
    if let Some(exif_bytes) = dyn_image.exif() {
        return Some(exif_bytes.to_vec());
    }

    // Some WebP writers emit raw TIFF bytes in the EXIF chunk without the "Exif\0\0" prefix.
    if let DynImage::WebP(webp) = dyn_image {
        if let Some(chunk) = webp.chunk_by_id(CHUNK_EXIF) {
            if let Some(data) = chunk.content().data() {
                let raw = data.strip_prefix(EXIF_PREFIX).unwrap_or(data.as_ref());
                if !raw.is_empty() {
                    return Some(raw.to_vec());
                }
            }
        }
    }

    None
}

pub fn read_exif_orientation(path: &Path) -> Option<u32> {
    let bytes = fs::read(path).ok()?;
    let ExifReadOutcome::Found(exif_data) = read_exif_from_bytes(&bytes, path).ok()? else {
        return None;
    };

    exif_data
        .get_field(Tag::Orientation, In::PRIMARY)
        .and_then(|field| field.value.get_uint(0))
}

pub fn inspect_image_exif(path: &Path) -> anyhow::Result<ImageExifReportPayload> {
    let metadata =
        fs::metadata(path).map_err(|error| map_file_io_error(error, path, "read metadata for"))?;
    if !metadata.is_file() {
        bail!("Selected path is not a file: {}", path.display());
    }

    let bytes = fs::read(path).map_err(|error| map_file_io_error(error, path, "read"))?;
    let exif_data = match read_exif_from_bytes(&bytes, path)? {
        ExifReadOutcome::Found(data) => data,
        ExifReadOutcome::EmptyContainer => {
            return Ok(ImageExifReportPayload {
                path: path.to_string_lossy().into_owned(),
                has_exif: false,
                has_gps: false,
                has_non_default_orientation: false,
                summary_count: 0,
                fields: Vec::new(),
                note: Some("No EXIF metadata found in this image.".into()),
            });
        }
        ExifReadOutcome::UnsupportedFormat => {
            return Ok(ImageExifReportPayload {
                path: path.to_string_lossy().into_owned(),
                has_exif: false,
                has_gps: false,
                has_non_default_orientation: false,
                summary_count: 0,
                fields: Vec::new(),
                note: Some(
                    "EXIF inspection applies to JPEG, PNG, WebP, TIFF, and HEIF images.".into(),
                ),
            });
        }
    };

    let mut has_gps = false;
    let has_non_default_orientation = exif_data
        .get_field(Tag::Orientation, In::PRIMARY)
        .and_then(|field| field.value.get_uint(0))
        .is_some_and(|val| (2..=8).contains(&val));
    let mut fields = Vec::new();
    let mut seen = HashSet::new();

    if let Some((lat, lon)) = extract_gps_decimal(&exif_data) {
        has_gps = true;
        fields.push(ImageExifFieldPayload {
            tag: "GPS Coordinates (Decimal)".into(),
            value: format!("{lat:.6}, {lon:.6}"),
            category: "gps".into(),
        });
    }

    for field in exif_data.fields() {
        if field.ifd_num == In::THUMBNAIL {
            continue;
        }

        if field.tag.context() == ExifContext::Gps {
            has_gps = true;
        }

        if field.tag == Tag::GPSInfoIFDPointer || field.tag == Tag::ExifIFDPointer {
            continue;
        }

        let tag_label = field.tag.to_string();
        let value_str = field
            .display_value()
            .with_unit(&exif_data)
            .to_string()
            .trim()
            .to_string();
        if value_str.is_empty() {
            continue;
        }

        let key = format!("{}:{}", field.ifd_num.index(), tag_label);
        if !seen.insert(key) {
            continue;
        }

        fields.push(ImageExifFieldPayload {
            tag: tag_label,
            value: value_str,
            category: classify_tag(field.tag).into(),
        });

        if fields.len() >= MAX_EXIF_FIELDS {
            break;
        }
    }

    fields.sort_by_key(|item| category_priority(&item.category));

    let summary_count = fields.len();
    let has_exif = summary_count > 0;
    Ok(ImageExifReportPayload {
        path: path.to_string_lossy().into_owned(),
        has_exif,
        has_gps,
        has_non_default_orientation,
        summary_count,
        fields,
        note: if has_exif {
            None
        } else {
            Some("No EXIF metadata found in this image.".into())
        },
    })
}

pub fn strip_metadata_lossless(input_path: &Path, output_path: &Path) -> anyhow::Result<()> {
    let input_bytes =
        fs::read(input_path).map_err(|error| map_file_io_error(error, input_path, "read"))?;
    let parsed = DynImage::from_bytes(input_bytes.into())
        .with_context(|| format!("Failed to parse image container for {}.", input_path.display()))?;

    let mut dyn_image = match parsed {
        Some(image) => image,
        None => bail!(
            "Lossless container metadata stripping currently supports JPEG, PNG, and WebP files. Turn off Privacy Clean Only to re-encode without metadata."
        ),
    };

    match &mut dyn_image {
        DynImage::Jpeg(jpeg) => {
            jpeg.set_exif(None);
            jpeg.segments_mut().retain(|segment| {
                let marker = segment.marker();
                if marker == markers::APP13 || marker == markers::COM {
                    return false;
                }
                if marker == markers::APP1 {
                    let data = segment.contents();
                    if data.starts_with(EXIF_PREFIX)
                        || data.starts_with(b"http://ns.adobe.com/xap/1.0/")
                        || data.starts_with(b"http://ns.adobe.com/xmp/extension/")
                    {
                        return false;
                    }
                }
                true
            });
        }
        DynImage::Png(png) => {
            png.set_exif(None);
            png.chunks_mut().retain(|chunk| {
                !matches!(
                    &chunk.kind(),
                    b"eXIf" | b"tEXt" | b"zTXt" | b"iTXt" | b"tIME"
                )
            });
        }
        DynImage::WebP(webp) => {
            webp.set_exif(None);
            webp.remove_chunks_by_id(CHUNK_XMP);
        }
    }

    write_dyn_image_atomically(dyn_image, output_path)?;
    Ok(())
}

pub fn preserve_exif_if_present(source_path: &Path, output_path: &Path) -> anyhow::Result<()> {
    let source_bytes =
        fs::read(source_path).map_err(|error| map_file_io_error(error, source_path, "read"))?;
    let Some(source_img) = DynImage::from_bytes(source_bytes.into())? else {
        return Ok(());
    };
    let Some(raw_exif) = source_img.exif() else {
        return Ok(());
    };

    let dest_bytes =
        fs::read(output_path).map_err(|error| map_file_io_error(error, output_path, "read"))?;
    let Some(mut dest_img) = DynImage::from_bytes(dest_bytes.into())? else {
        return Ok(());
    };

    dest_img.set_exif(Some(raw_exif));
    write_dyn_image_atomically(dest_img, output_path)
}

fn write_dyn_image_atomically(dyn_image: DynImage, output_path: &Path) -> anyhow::Result<()> {
    let parent = output_path
        .parent()
        .filter(|dir| !dir.as_os_str().is_empty())
        .unwrap_or_else(|| Path::new("."));
    let temp_path = parent.join(format!(
        ".forion-clean-{}.tmp",
        uuid::Uuid::new_v4()
    ));

    let write_result = (|| -> anyhow::Result<()> {
        let out_file =
            File::create(&temp_path).map_err(|error| map_file_io_error(error, &temp_path, "create"))?;
        dyn_image
            .encoder()
            .write_to(out_file)
            .with_context(|| format!("Failed to write image container to {}.", output_path.display()))?;
        Ok(())
    })();

    if let Err(error) = write_result {
        let _ = fs::remove_file(&temp_path);
        return Err(error);
    }

    if output_path.exists() {
        let _ = fs::remove_file(output_path);
    }

    fs::rename(&temp_path, output_path).map_err(|error| {
        let _ = fs::remove_file(&temp_path);
        map_file_io_error(error, output_path, "finalize image at")
    })?;

    Ok(())
}

fn classify_tag(tag: Tag) -> &'static str {
    if tag.context() == ExifContext::Gps {
        return "gps";
    }
    if matches!(
        tag,
        Tag::Make
            | Tag::Model
            | Tag::LensMake
            | Tag::LensModel
            | Tag::LensSpecification
            | Tag::BodySerialNumber
            | Tag::LensSerialNumber
    ) {
        return "camera";
    }
    if matches!(
        tag,
        Tag::DateTime
            | Tag::DateTimeOriginal
            | Tag::DateTimeDigitized
            | Tag::ExposureTime
            | Tag::FNumber
            | Tag::PhotographicSensitivity
            | Tag::ISOSpeed
            | Tag::FocalLength
            | Tag::FocalLengthIn35mmFilm
            | Tag::Flash
            | Tag::WhiteBalance
            | Tag::ExposureBiasValue
            | Tag::MeteringMode
            | Tag::ExposureProgram
    ) {
        return "capture";
    }
    if matches!(
        tag,
        Tag::Software
            | Tag::Artist
            | Tag::Copyright
            | Tag::ImageDescription
            | Tag::UserComment
    ) {
        return "software";
    }
    "other"
}

fn category_priority(category: &str) -> u8 {
    match category {
        "gps" => 0,
        "camera" => 1,
        "capture" => 2,
        "software" => 3,
        _ => 4,
    }
}

fn extract_gps_decimal(exif_data: &Exif) -> Option<(f64, f64)> {
    let mut lat_dms = None;
    let mut lat_ref = None;
    let mut lon_dms = None;
    let mut lon_ref = None;

    for field in exif_data.fields() {
        match field.tag {
            Tag::GPSLatitude => lat_dms = rational_to_dms(&field.value),
            Tag::GPSLongitude => lon_dms = rational_to_dms(&field.value),
            Tag::GPSLatitudeRef => lat_ref = ascii_first_char(&field.value),
            Tag::GPSLongitudeRef => lon_ref = ascii_first_char(&field.value),
            _ => {}
        }
    }

    let lat_abs = lat_dms?;
    let lon_abs = lon_dms?;
    let lat = if matches!(lat_ref, Some('S' | 's')) {
        -lat_abs
    } else {
        lat_abs
    };
    let lon = if matches!(lon_ref, Some('W' | 'w')) {
        -lon_abs
    } else {
        lon_abs
    };
    Some((lat, lon))
}

fn rational_to_dms(value: &Value) -> Option<f64> {
    let rationals = match value {
        Value::Rational(v) if v.len() >= 3 => v,
        _ => return None,
    };
    let deg = if rationals[0].denom != 0 {
        rationals[0].num as f64 / rationals[0].denom as f64
    } else {
        return None;
    };
    let min = if rationals[1].denom != 0 {
        rationals[1].num as f64 / rationals[1].denom as f64
    } else {
        0.0
    };
    let sec = if rationals[2].denom != 0 {
        rationals[2].num as f64 / rationals[2].denom as f64
    } else {
        0.0
    };
    Some(deg + min / 60.0 + sec / 3600.0)
}

fn ascii_first_char(value: &Value) -> Option<char> {
    match value {
        Value::Ascii(items) => items
            .first()
            .and_then(|bytes| bytes.first())
            .map(|byte| *byte as char),
        _ => None,
    }
}

#[cfg(test)]
pub(super) mod tests {
    use super::*;
    use image::DynamicImage;
    use img_parts::jpeg::{Jpeg, JpegSegment};
    use img_parts::riff::{RiffChunk, RiffContent};
    use img_parts::webp::WebP;
    use img_parts::ImageICC;

    fn write_u16_be(buf: &mut Vec<u8>, value: u16) {
        buf.extend_from_slice(&value.to_be_bytes());
    }

    fn write_u32_be(buf: &mut Vec<u8>, value: u32) {
        buf.extend_from_slice(&value.to_be_bytes());
    }

    fn write_ifd_entry(
        buf: &mut Vec<u8>,
        tag: u16,
        field_type: u16,
        count: u32,
        value_or_offset: u32,
    ) {
        write_u16_be(buf, tag);
        write_u16_be(buf, field_type);
        write_u32_be(buf, count);
        write_u32_be(buf, value_or_offset);
    }

    pub(in super::super) fn build_synthetic_tiff_with_gps() -> Vec<u8> {
        let mut tiff = Vec::new();
        // Big-endian TIFF Header: "MM", 0x002A, offset to IFD0 = 8
        tiff.extend_from_slice(b"MM");
        write_u16_be(&mut tiff, 0x002A);
        write_u32_be(&mut tiff, 8);

        // IFD0 at offset 8: 2 entries (Make, GPSInfoIFDPointer) -> 2 + 2*12 + 4 = 30 bytes (ends at 38)
        let make_offset = 38_u32;
        let make_bytes = b"ForionCam\0";
        let gps_ifd_offset = 48_u32;

        write_u16_be(&mut tiff, 2);
        write_ifd_entry(&mut tiff, 0x010F, 2, make_bytes.len() as u32, make_offset);
        write_ifd_entry(&mut tiff, 0x8825, 4, 1, gps_ifd_offset);
        write_u32_be(&mut tiff, 0);

        tiff.extend_from_slice(make_bytes);
        debug_assert_eq!(tiff.len() as u32, gps_ifd_offset);

        // GPS IFD at offset 48: 4 entries (LatRef, Lat, LonRef, Lon)
        let lat_data_offset = gps_ifd_offset + 54;
        let lon_data_offset = lat_data_offset + 24;

        write_u16_be(&mut tiff, 4);
        write_ifd_entry(&mut tiff, 0x0001, 2, 2, u32::from_be_bytes(*b"N\0\0\0"));
        write_ifd_entry(&mut tiff, 0x0002, 5, 3, lat_data_offset);
        write_ifd_entry(&mut tiff, 0x0003, 2, 2, u32::from_be_bytes(*b"W\0\0\0"));
        write_ifd_entry(&mut tiff, 0x0004, 5, 3, lon_data_offset);
        write_u32_be(&mut tiff, 0);

        debug_assert_eq!(tiff.len() as u32, lat_data_offset);
        for (num, den) in [(37_u32, 1_u32), (46, 1), (30, 1)] {
            write_u32_be(&mut tiff, num);
            write_u32_be(&mut tiff, den);
        }
        debug_assert_eq!(tiff.len() as u32, lon_data_offset);
        for (num, den) in [(122_u32, 1_u32), (25, 1), (10, 1)] {
            write_u32_be(&mut tiff, num);
            write_u32_be(&mut tiff, den);
        }

        tiff
    }

    pub(in super::super) fn build_synthetic_exif_app1_with_orientation(orientation: u16) -> Vec<u8> {
        let mut tiff = Vec::new();
        tiff.extend_from_slice(b"MM");
        write_u16_be(&mut tiff, 0x002A);
        write_u32_be(&mut tiff, 8);

        // IFD0 with 1 entry: Orientation (tag 0x0112, SHORT = 3, count = 1, inline value in high 16 bits)
        write_u16_be(&mut tiff, 1);
        write_ifd_entry(&mut tiff, 0x0112, 3, 1, (orientation as u32) << 16);
        write_u32_be(&mut tiff, 0);

        let mut app1 = Vec::with_capacity(EXIF_PREFIX.len() + tiff.len());
        app1.extend_from_slice(EXIF_PREFIX);
        app1.extend_from_slice(&tiff);
        app1
    }

    #[test]
    fn inspects_and_losslessly_strips_jpeg_exif_and_gps_while_preserving_icc() {
        let dir = std::env::temp_dir().join(format!("forion-exif-tests-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&dir).expect("temp dir should be created");

        let base_path = dir.join("base.jpg");
        let src_path = dir.join("with_gps.jpg");
        let clean_path = dir.join("cleaned.jpg");

        let img = DynamicImage::new_rgb8(4, 4);
        img.save_with_format(&base_path, image::ImageFormat::Jpeg)
            .expect("base jpeg should encode");

        let raw_base = fs::read(&base_path).expect("base jpeg readable");
        let mut jpeg = Jpeg::from_bytes(raw_base.into()).expect("jpeg parses");
        jpeg.set_icc_profile(Some(b"TEST_ICC_PROFILE".to_vec().into()));
        let mut app1_payload = EXIF_PREFIX.to_vec();
        app1_payload.extend_from_slice(&build_synthetic_tiff_with_gps());
        jpeg.segments_mut()
            .insert(0, JpegSegment::new_with_contents(markers::APP1, app1_payload.into()));

        let mut src_out = Vec::new();
        jpeg.encoder().write_to(&mut src_out).expect("writes synthetic jpeg");
        fs::write(&src_path, src_out).expect("writes src file");

        let report_before = inspect_image_exif(&src_path).expect("inspect before should succeed");
        assert!(report_before.has_exif);
        assert!(report_before.has_gps);
        assert!(!report_before.has_non_default_orientation);
        assert!(report_before
            .fields
            .iter()
            .any(|field| field.tag == "Make" && field.value.contains("ForionCam")));
        assert!(report_before
            .fields
            .iter()
            .any(|field| field.tag == "GPS Coordinates (Decimal)"));

        strip_metadata_lossless(&src_path, &clean_path).expect("strip should succeed");

        let decoded = image::open(&clean_path).expect("cleaned jpeg must still decode cleanly");
        assert_eq!(decoded.width(), 4);
        assert_eq!(decoded.height(), 4);

        let report_after = inspect_image_exif(&clean_path).expect("inspect after should succeed");
        assert!(!report_after.has_exif);
        assert!(!report_after.has_gps);
        assert!(report_after.fields.is_empty());

        let clean_bytes = fs::read(&clean_path).expect("cleaned bytes readable");
        let clean_jpeg = Jpeg::from_bytes(clean_bytes.into()).expect("cleaned jpeg parses");
        assert_eq!(
            clean_jpeg.icc_profile().as_deref(),
            Some(b"TEST_ICC_PROFILE".as_slice())
        );

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn inspects_and_losslessly_strips_webp_exif_gps_and_xmp() {
        let dir = std::env::temp_dir().join(format!("forion-webp-exif-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&dir).expect("temp dir should be created");

        let base_path = dir.join("base.webp");
        let src_path = dir.join("with_gps.webp");
        let clean_path = dir.join("cleaned.webp");

        let img = DynamicImage::new_rgb8(4, 4);
        img.save_with_format(&base_path, image::ImageFormat::WebP)
            .expect("base webp should encode");

        let raw_base = fs::read(&base_path).expect("base webp readable");
        let mut webp = WebP::from_bytes(raw_base.into()).expect("webp parses");
        let tiff = build_synthetic_tiff_with_gps();
        webp.set_exif(Some(tiff.into()));
        webp.chunks_mut().push(RiffChunk::new(
            CHUNK_XMP,
            RiffContent::Data(b"<x:xmpmeta/>".to_vec().into()),
        ));

        let mut src_out = Vec::new();
        webp.encoder().write_to(&mut src_out).expect("writes synthetic webp");
        fs::write(&src_path, src_out).expect("writes src webp");

        let report_before = inspect_image_exif(&src_path).expect("inspect webp before should succeed");
        assert!(report_before.has_exif);
        assert!(report_before.has_gps);
        assert!(report_before
            .fields
            .iter()
            .any(|field| field.tag == "GPS Coordinates (Decimal)"));

        strip_metadata_lossless(&src_path, &clean_path).expect("strip webp should succeed");

        let decoded = image::open(&clean_path).expect("cleaned webp must decode cleanly");
        assert_eq!(decoded.width(), 4);
        assert_eq!(decoded.height(), 4);

        let report_after = inspect_image_exif(&clean_path).expect("inspect webp after should succeed");
        assert!(!report_after.has_exif);
        assert!(!report_after.has_gps);
        assert!(report_after.fields.is_empty());

        let clean_bytes = fs::read(&clean_path).expect("cleaned webp readable");
        let clean_webp = WebP::from_bytes(clean_bytes.into()).expect("cleaned webp parses");
        assert!(clean_webp.chunk_by_id(CHUNK_EXIF).is_none());
        assert!(clean_webp.chunk_by_id(CHUNK_XMP).is_none());

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn reports_non_default_orientation_in_exif_inspection() {
        let dir = std::env::temp_dir().join(format!("forion-exif-orient-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&dir).expect("temp dir should be created");

        let base_path = dir.join("base.jpg");
        let oriented_path = dir.join("rotated.jpg");

        DynamicImage::new_rgb8(16, 8)
            .save_with_format(&base_path, image::ImageFormat::Jpeg)
            .expect("base jpeg should encode");
        let mut jpeg = Jpeg::from_bytes(fs::read(&base_path).expect("readable").into()).expect("parses");
        jpeg.segments_mut().insert(
            0,
            JpegSegment::new_with_contents(
                markers::APP1,
                build_synthetic_exif_app1_with_orientation(6).into(),
            ),
        );

        let mut out = Vec::new();
        jpeg.encoder().write_to(&mut out).expect("writes oriented jpeg");
        fs::write(&oriented_path, out).expect("writes file");

        let report = inspect_image_exif(&oriented_path).expect("inspect should succeed");
        assert!(report.has_exif);
        assert!(report.has_non_default_orientation);
        assert_eq!(read_exif_orientation(&oriented_path), Some(6));

        let _ = fs::remove_dir_all(&dir);
    }
}
