use std::path::{Path, PathBuf};

use anyhow::Result;

use crate::models::ImageOutputFormatPayload;

pub fn build_output_path(
    output_folder: &Path,
    source_path: &Path,
    output_format: &ImageOutputFormatPayload,
) -> Result<PathBuf> {
    let stem = source_path
        .file_stem()
        .and_then(|value| value.to_str())
        .filter(|value| !value.is_empty())
        .unwrap_or("image");
    let extension = output_format.extension();
    let mut candidate = output_folder.join(format!("{stem}.{extension}"));

    if candidate == source_path || candidate.exists() {
        candidate = output_folder.join(format!("{stem}-forion-converted.{extension}"));
        let mut suffix = 2_u32;

        while candidate == source_path || candidate.exists() {
            candidate = output_folder.join(format!("{stem}-forion-converted-{suffix}.{extension}"));
            suffix += 1;
        }
    }

    Ok(candidate)
}

pub fn build_clean_output_path(output_folder: &Path, source_path: &Path) -> Result<PathBuf> {
    let stem = source_path
        .file_stem()
        .and_then(|value| value.to_str())
        .filter(|value| !value.is_empty())
        .unwrap_or("image");
    let extension = source_path
        .extension()
        .and_then(|value| value.to_str())
        .filter(|value| !value.is_empty())
        .unwrap_or("jpg");

    let mut candidate = output_folder.join(format!("{stem}-clean.{extension}"));
    if candidate == source_path || candidate.exists() {
        let mut suffix = 2_u32;
        while candidate == source_path || candidate.exists() {
            candidate = output_folder.join(format!("{stem}-clean-{suffix}.{extension}"));
            suffix += 1;
        }
    }

    Ok(candidate)
}

pub fn get_base_name(path: &str) -> String {
    Path::new(path)
        .file_name()
        .and_then(|value| value.to_str())
        .map(ToOwned::to_owned)
        .unwrap_or_else(|| "image-file".into())
}

#[cfg(test)]
mod tests {
    use std::env;

    use super::*;

    #[test]
    fn output_path_avoids_overwriting_source_file() {
        let output_folder = env::temp_dir().join("forion-image-converter-tests");
        let source_path = output_folder.join("sample.png");
        let output_path =
            build_output_path(&output_folder, &source_path, &ImageOutputFormatPayload::Png)
                .expect("output path should be generated");

        assert_ne!(output_path, source_path);
        assert!(output_path
            .file_name()
            .and_then(|value| value.to_str())
            .unwrap_or_default()
            .starts_with("sample-forion-converted"));
    }
}
