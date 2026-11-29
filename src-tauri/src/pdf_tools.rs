use std::collections::{BTreeMap, HashMap, HashSet, VecDeque};
use std::fs::{self, File};
use std::io::BufWriter;
use std::path::{Path, PathBuf};

use anyhow::{anyhow, bail, Context};
use lopdf::{Document, Object, ObjectId};
use pdfium_render::prelude::{PdfRenderConfig, Pdfium};
use printpdf::{
    Mm, Op, PdfDocument, PdfPage, PdfSaveOptions, PdfWarnMsg, Px, RawImage, XObjectTransform,
};
use tauri::{Emitter, Manager};

use crate::services::file_io::map_file_io_error;
use crate::models::{
    ImageToPdfResponsePayload, PdfMergeResponsePayload, PdfMetadataPayload,
    PdfMetadataUpdatePayload, PdfSplitResponsePayload, PdfToImagesResponsePayload,
    PdfToolsProgressPayload,
};

const PDF_TOOLS_PROGRESS_EVENT: &str = "pdf-tools-progress";
const DEFAULT_IMAGE_DPI: f32 = 300.0;
const PDF_TO_IMAGE_RENDER_WIDTH: i32 = 2200;

pub async fn merge_pdfs_payload(
    window: tauri::Window,
    files: Vec<String>,
    output_path: String,
) -> anyhow::Result<PdfMergeResponsePayload> {
    let app_handle = window.app_handle().clone();
    let window_label = window.label().to_string();

    tokio::task::spawn_blocking(move || {
        merge_pdfs_blocking(&files, &output_path, |item_name, completed, total, message| {
            emit_pdf_tools_progress(
                &app_handle,
                &window_label,
                "merge",
                item_name,
                completed,
                total,
                message,
            )
        })
    })
    .await
    .context("PDF merge worker panicked before completing.")?
}

fn apply_inherited_page_attributes(document: &Document, page_dict: &mut lopdf::Dictionary) {
    const INHERITABLE_KEYS: [&[u8]; 4] = [b"MediaBox", b"CropBox", b"Resources", b"Rotate"];
    let mut current_parent = page_dict
        .get(b"Parent")
        .ok()
        .and_then(|obj| obj.as_reference().ok());
    let mut visited = std::collections::HashSet::new();

    while let Some(parent_id) = current_parent {
        if !visited.insert(parent_id) {
            break;
        }
        let Ok(parent_dict) = document.get_object(parent_id).and_then(|o| o.as_dict()) else {
            break;
        };
        for key in INHERITABLE_KEYS {
            if page_dict.get(key).is_err() {
                if let Ok(value) = parent_dict.get(key) {
                    page_dict.set(key, value.clone());
                }
            }
        }
        current_parent = parent_dict
            .get(b"Parent")
            .ok()
            .and_then(|obj| obj.as_reference().ok());
    }
}

fn merge_pdfs_blocking<F>(
    files: &[String],
    output_path: &str,
    mut on_progress: F,
) -> anyhow::Result<PdfMergeResponsePayload>
where
    F: FnMut(&str, usize, usize, &str) -> anyhow::Result<()>,
{
    validate_pdf_input_files(files, 2)?;
    validate_output_pdf_path(output_path)?;

    let total_files = files.len();
    let mut max_id = 1_u32;
    let mut total_pages = 0_usize;
    let mut documents_pages: Vec<(ObjectId, Object)> = Vec::new();
    let mut documents_objects = BTreeMap::new();
    let mut merged_document = Document::with_version("1.5");

    on_progress("Preparing merge queue", 0, total_files, "Validating PDF files")?;

    for (index, file_path) in files.iter().enumerate() {
        let file_name = get_base_name(file_path);
        let mut document = load_pdf_document(file_path)?;

        document.renumber_objects_with(max_id);
        max_id = document.max_id + 1;

        let page_ids: Vec<ObjectId> = document.get_pages().into_values().collect();
        for object_id in &page_ids {
            let mut object = document
                .get_object(*object_id)
                .with_context(|| format!("Failed to read page object in {file_name}."))?
                .to_owned();
            if let Ok(page_dict) = object.as_dict_mut() {
                // Materialize inherited MediaBox/Resources onto each Page before reparenting.
                apply_inherited_page_attributes(&document, page_dict);
            }
            documents_pages.push((*object_id, object));
        }

        total_pages += page_ids.len();
        documents_objects.extend(document.objects);

        on_progress(
            &file_name,
            index + 1,
            total_files,
            &format!("Merged {file_name}"),
        )?;
    }

    let mut catalog_object: Option<(ObjectId, Object)> = None;
    let mut pages_object: Option<(ObjectId, Object)> = None;

    for (object_id, object) in documents_objects {
        match object.type_name().unwrap_or(b"") {
            b"Catalog" => {
                if catalog_object.is_none() {
                    catalog_object = Some((object_id, object));
                }
            }
            b"Pages" => {
                if let Ok(dictionary) = object.as_dict() {
                    // Preserve first Pages root without inheriting MediaBox/Resources;
                    // Kids and Count are rebuilt from documents_pages below.
                    if pages_object.is_none() {
                        let mut root_pages = dictionary.clone();
                        root_pages.remove(b"MediaBox");
                        root_pages.remove(b"CropBox");
                        root_pages.remove(b"Resources");
                        root_pages.remove(b"Rotate");
                        pages_object = Some((object_id, Object::Dictionary(root_pages)));
                    }
                }
            }
            b"Page" | b"Outlines" | b"Outline" => {}
            _ => {
                merged_document.objects.insert(object_id, object);
            }
        }
    }

    let (pages_id, pages_object) = pages_object
        .ok_or_else(|| anyhow!("Pages root not found while merging PDF documents."))?;
    let (catalog_id, catalog_object) = catalog_object
        .ok_or_else(|| anyhow!("Catalog root not found while merging PDF documents."))?;

    for (object_id, object) in &documents_pages {
        if let Ok(dictionary) = object.as_dict() {
            let mut dictionary = dictionary.clone();
            dictionary.set("Parent", pages_id);
            merged_document
                .objects
                .insert(*object_id, Object::Dictionary(dictionary));
        }
    }

    if let Ok(dictionary) = pages_object.as_dict() {
        let mut dictionary = dictionary.clone();
        dictionary.set("Count", documents_pages.len() as u32);
        dictionary.set(
            "Kids",
            documents_pages
                .iter()
                .map(|(object_id, _)| Object::Reference(*object_id))
                .collect::<Vec<_>>(),
        );
        merged_document
            .objects
            .insert(pages_id, Object::Dictionary(dictionary));
    }

    if let Ok(dictionary) = catalog_object.as_dict() {
        let mut dictionary = dictionary.clone();
        dictionary.set("Pages", pages_id);
        dictionary.remove(b"Outlines");
        merged_document
            .objects
            .insert(catalog_id, Object::Dictionary(dictionary));
    }

    merged_document.trailer.set("Root", catalog_id);
    merged_document.max_id = merged_document.objects.len() as u32;
    merged_document.renumber_objects();

    let output_path_buf = PathBuf::from(output_path);
    ensure_parent_directory(&output_path_buf)?;
    merged_document.save(&output_path_buf).with_context(|| {
        format!(
            "Failed to save merged PDF to {}.",
            output_path_buf.display()
        )
    })?;

    Ok(PdfMergeResponsePayload {
        output_path: output_path.to_string(),
        merged_files: total_files,
        total_pages,
    })
}

pub async fn split_pdf_payload(
    window: tauri::Window,
    file: String,
    output_dir: String,
    mode: Option<String>,
    page_range: Option<String>,
) -> anyhow::Result<PdfSplitResponsePayload> {
    let app_handle = window.app_handle().clone();
    let window_label = window.label().to_string();

    tokio::task::spawn_blocking(move || {
        split_pdf_blocking(
            &file,
            &output_dir,
            mode.as_deref(),
            page_range.as_deref(),
            |item_name, completed, total, message| {
                emit_pdf_tools_progress(
                    &app_handle,
                    &window_label,
                    "split",
                    item_name,
                    completed,
                    total,
                    message,
                )
            },
        )
    })
    .await
    .context("PDF split worker panicked before completing.")?
}

/// Parses a comma-separated 1-based page specification such as `"1-5, 8, 12-15"`
/// into an ordered, deduplicated list of page numbers within `1..=total_pages`.
pub fn parse_page_range(spec: &str, total_pages: usize) -> anyhow::Result<Vec<u32>> {
    if total_pages == 0 {
        bail!("Cannot resolve page range for an empty PDF.");
    }

    let trimmed = spec.trim();
    if trimmed.is_empty() {
        bail!("Page range cannot be empty.");
    }

    let max_page = u32::try_from(total_pages).unwrap_or(u32::MAX);
    let mut selected = Vec::new();
    let mut seen = HashSet::new();

    for raw_token in trimmed.split(',') {
        let token = raw_token.trim();
        if token.is_empty() {
            bail!("Page range contains an empty entry.");
        }

        if let Some((start_raw, end_raw)) = token.split_once('-') {
            if end_raw.contains('-') {
                bail!("Invalid range token: {token}");
            }
            let start = start_raw
                .trim()
                .parse::<u32>()
                .with_context(|| format!("Invalid start page in range: {token}"))?;
            let end = end_raw
                .trim()
                .parse::<u32>()
                .with_context(|| format!("Invalid end page in range: {token}"))?;

            if start == 0 || end == 0 {
                bail!("Page numbers must start at 1 (got {token}).");
            }
            if start > end {
                bail!("Page range cannot be reversed ({start}-{end}).");
            }
            if end > max_page {
                bail!("Page {end} exceeds document total of {total_pages} pages.");
            }

            for page in start..=end {
                if seen.insert(page) {
                    selected.push(page);
                }
            }
        } else {
            let page = token
                .parse::<u32>()
                .with_context(|| format!("Invalid page number: {token}"))?;
            if page == 0 {
                bail!("Page numbers must start at 1.");
            }
            if page > max_page {
                bail!("Page {page} exceeds document total of {total_pages} pages.");
            }
            if seen.insert(page) {
                selected.push(page);
            }
        }
    }

    Ok(selected)
}

fn collect_object_references(object: &Object, queue: &mut VecDeque<ObjectId>) {
    match object {
        Object::Reference(id) => queue.push_back(*id),
        Object::Array(items) => {
            for item in items {
                collect_object_references(item, queue);
            }
        }
        Object::Dictionary(dict) => {
            for (_, value) in dict.iter() {
                collect_object_references(value, queue);
            }
        }
        Object::Stream(stream) => {
            for (_, value) in stream.dict.iter() {
                collect_object_references(value, queue);
            }
        }
        _ => {}
    }
}

fn rewrite_object_references(object: &mut Object, id_map: &HashMap<ObjectId, ObjectId>) {
    match object {
        Object::Reference(id) => {
            if let Some(&mapped_id) = id_map.get(id) {
                *id = mapped_id;
            } else {
                *object = Object::Null;
            }
        }
        Object::Array(items) => {
            for item in items.iter_mut() {
                rewrite_object_references(item, id_map);
            }
        }
        Object::Dictionary(dict) => {
            for (_, value) in dict.iter_mut() {
                rewrite_object_references(value, id_map);
            }
        }
        Object::Stream(stream) => {
            for (_, value) in stream.dict.iter_mut() {
                rewrite_object_references(value, id_map);
            }
        }
        _ => {}
    }
}

/// Builds a standalone `lopdf::Document` containing only `page_numbers` and their reachable objects,
/// avoiding $O(N^2)$ full-document cloning during splits.
fn build_document_from_pages_with_map(
    source: &Document,
    source_pages: &BTreeMap<u32, ObjectId>,
    page_numbers: &[u32],
) -> anyhow::Result<Document> {
    if page_numbers.is_empty() {
        bail!("At least one page number is required.");
    }

    let mut dest = Document::with_version(source.version.clone());
    let pages_id = dest.new_object_id();
    let catalog_id = dest.new_object_id();

    let mut id_map: HashMap<ObjectId, ObjectId> = HashMap::new();
    let mut queue: VecDeque<ObjectId> = VecDeque::new();
    let mut page_entries: Vec<(ObjectId, lopdf::Dictionary)> =
        Vec::with_capacity(page_numbers.len());

    // Pre-allocate destination IDs for target pages so self-references (e.g. /P) map cleanly.
    for &page_number in page_numbers {
        let &src_page_id = source_pages
            .get(&page_number)
            .ok_or_else(|| anyhow!("Page {page_number} was not found in the PDF."))?;
        let src_dict = source
            .get_object(src_page_id)
            .and_then(|obj| obj.as_dict())
            .with_context(|| format!("Failed to read page {page_number} dictionary."))?;

        let mut page_dict = src_dict.clone();
        apply_inherited_page_attributes(source, &mut page_dict);
        page_dict.remove(b"Parent");
        page_dict.remove(b"B");
        page_dict.remove(b"StructParents");

        let dest_page_id = dest.new_object_id();
        id_map.insert(src_page_id, dest_page_id);

        for (_, value) in page_dict.iter() {
            collect_object_references(value, &mut queue);
        }

        page_entries.push((dest_page_id, page_dict));
    }

    let mut cloned_objects: Vec<(ObjectId, Object)> = Vec::new();
    let mut skipped_ids: HashSet<ObjectId> = HashSet::new();

    while let Some(old_id) = queue.pop_front() {
        if id_map.contains_key(&old_id) || skipped_ids.contains(&old_id) {
            continue;
        }

        let Ok(src_object) = source.get_object(old_id) else {
            skipped_ids.insert(old_id);
            continue;
        };

        // Never drag sibling Page trees or Catalog objects into extracted documents.
        if matches!(
            src_object.type_name().unwrap_or(b""),
            b"Page" | b"Pages" | b"Catalog"
        ) {
            skipped_ids.insert(old_id);
            continue;
        }

        let new_id = dest.new_object_id();
        id_map.insert(old_id, new_id);

        let cloned = src_object.clone();
        collect_object_references(&cloned, &mut queue);
        cloned_objects.push((new_id, cloned));
    }

    for (new_id, mut object) in cloned_objects {
        rewrite_object_references(&mut object, &id_map);
        dest.objects.insert(new_id, object);
    }

    let mut kid_refs = Vec::with_capacity(page_entries.len());
    for (dest_page_id, mut page_dict) in page_entries {
        let mut dict_obj = Object::Dictionary(std::mem::take(&mut page_dict));
        rewrite_object_references(&mut dict_obj, &id_map);
        if let Ok(dict) = dict_obj.as_dict_mut() {
            dict.set("Parent", Object::Reference(pages_id));
        }
        dest.objects.insert(dest_page_id, dict_obj);
        kid_refs.push(Object::Reference(dest_page_id));
    }

    let mut pages_dict = lopdf::Dictionary::new();
    pages_dict.set("Type", Object::Name(b"Pages".to_vec()));
    pages_dict.set("Count", Object::Integer(kid_refs.len() as i64));
    pages_dict.set("Kids", Object::Array(kid_refs));
    dest.objects
        .insert(pages_id, Object::Dictionary(pages_dict));

    let mut catalog_dict = lopdf::Dictionary::new();
    catalog_dict.set("Type", Object::Name(b"Catalog".to_vec()));
    catalog_dict.set("Pages", Object::Reference(pages_id));
    dest.objects
        .insert(catalog_id, Object::Dictionary(catalog_dict));

    dest.trailer.set("Root", Object::Reference(catalog_id));
    Ok(dest)
}

fn sanitize_range_tag(spec: &str) -> String {
    let mut tag = String::with_capacity(spec.len().min(40));
    let mut prev_underscore = false;

    for ch in spec.trim().chars() {
        if ch.is_ascii_alphanumeric() || ch == '-' {
            tag.push(ch);
            prev_underscore = false;
        } else if !prev_underscore {
            tag.push('_');
            prev_underscore = true;
        }
        if tag.len() >= 40 {
            break;
        }
    }

    let trimmed = tag.trim_matches('_').to_string();
    if trimmed.is_empty() {
        "selection".to_string()
    } else {
        trimmed
    }
}

fn split_pdf_blocking<F>(
    file: &str,
    output_dir: &str,
    mode: Option<&str>,
    page_range: Option<&str>,
    mut on_progress: F,
) -> anyhow::Result<PdfSplitResponsePayload>
where
    F: FnMut(&str, usize, usize, &str) -> anyhow::Result<()>,
{
    validate_pdf_input_file(file)?;
    let source_document = load_pdf_document(file)?;
    let pages = source_document.get_pages();

    if pages.is_empty() {
        bail!("The selected PDF does not contain any pages to split.");
    }

    let split_mode = match mode.map(str::trim).filter(|m| !m.is_empty()) {
        None | Some("per-page") => "per-page",
        Some("extract-range") => "extract-range",
        Some(other) => bail!("Unsupported split mode: {other}"),
    };

    let output_dir_path = PathBuf::from(output_dir);
    ensure_directory(&output_dir_path)?;

    let total_pages = pages.len();
    let digits = total_pages.to_string().len().max(3);
    let source_stem = get_file_stem(file, "document");

    let target_pages: Vec<u32> = match page_range.map(str::trim).filter(|r| !r.is_empty()) {
        Some(spec) => parse_page_range(spec, total_pages)?,
        None => {
            if split_mode == "extract-range" {
                bail!("Enter a page range (for example, 1-5, 8) before extracting.");
            }
            pages.keys().copied().collect()
        }
    };

    if split_mode == "extract-range" {
        let total_selected = target_pages.len();
        on_progress(&get_base_name(file), 0, 1, "Extracting selected page range")?;

        let mut extracted_doc =
            build_document_from_pages_with_map(&source_document, &pages, &target_pages)?;
        let tag = sanitize_range_tag(page_range.unwrap_or("selection"));
        let output_path = output_dir_path.join(format!("{source_stem}-pages-{tag}.pdf"));

        extracted_doc.save(&output_path).with_context(|| {
            format!("Failed to save extracted PDF to {}.", output_path.display())
        })?;

        on_progress(
            &format!("{total_selected} pages"),
            1,
            1,
            &format!("Extracted {total_selected} pages"),
        )?;

        return Ok(PdfSplitResponsePayload {
            output_dir: output_dir.to_string(),
            generated_files: vec![output_path.to_string_lossy().into_owned()],
            total_pages,
            processed_pages: total_selected,
        });
    }

    let total_selected = target_pages.len();
    let mut generated_files = Vec::with_capacity(total_selected);

    on_progress(&get_base_name(file), 0, total_selected, "Preparing PDF split")?;

    for (index, &page_number) in target_pages.iter().enumerate() {
        let mut split_document =
            build_document_from_pages_with_map(&source_document, &pages, &[page_number])?;

        let output_path =
            build_split_output_path(&output_dir_path, &source_stem, page_number, digits);

        split_document.save(&output_path).with_context(|| {
            format!("Failed to save split page to {}.", output_path.display())
        })?;

        generated_files.push(output_path.to_string_lossy().into_owned());

        on_progress(
            &format!("Page {page_number}"),
            index + 1,
            total_selected,
            &format!("Saved page {page_number}"),
        )?;
    }

    Ok(PdfSplitResponsePayload {
        output_dir: output_dir.to_string(),
        generated_files,
        total_pages,
        processed_pages: total_selected,
    })
}

pub async fn image_to_pdf_payload(
    window: tauri::Window,
    files: Vec<String>,
    output_path: String,
) -> anyhow::Result<ImageToPdfResponsePayload> {
    let app_handle = window.app_handle().clone();
    let window_label = window.label().to_string();

    tokio::task::spawn_blocking(move || {
        validate_image_input_files(&files)?;
        validate_output_pdf_path(&output_path)?;

        let mut document = PdfDocument::new("Forion Utility Suite - Image to PDF");
        let mut pages = Vec::with_capacity(files.len());
        let mut warnings = Vec::<PdfWarnMsg>::new();
        let total_files = files.len();

        emit_pdf_tools_progress(
            &app_handle,
            &window_label,
            "image-to-pdf",
            "Preparing image queue",
            0,
            total_files,
            "Validating source images",
        )?;

        for (index, file_path) in files.iter().enumerate() {
            let file_name = get_base_name(file_path);
            let page = create_pdf_page_from_image(&mut document, file_path, &mut warnings)?;
            pages.push(page);

            emit_pdf_tools_progress(
                &app_handle,
                &window_label,
                "image-to-pdf",
                &file_name,
                index + 1,
                total_files,
                &format!("Added {file_name} to PDF"),
            )?;
        }

        document.with_pages(pages);

        let output_path_buf = PathBuf::from(&output_path);
        ensure_parent_directory(&output_path_buf)?;
        let file = File::create(&output_path_buf)
            .map_err(|error| map_file_io_error(error, &output_path_buf, "create"))?;
        let mut writer = BufWriter::new(file);
        document.save_writer(&mut writer, &PdfSaveOptions::default(), &mut warnings);

        Ok(ImageToPdfResponsePayload {
            output_path,
            source_files: total_files,
            total_pages: total_files,
        })
    })
    .await
    .context("Image to PDF worker panicked before completing.")?
}

fn create_pdf_page_from_image(
    document: &mut PdfDocument,
    file_path: &str,
    warnings: &mut Vec<PdfWarnMsg>,
) -> anyhow::Result<PdfPage> {
    let file_name = get_base_name(file_path);
    let image_bytes = fs::read(file_path)
        .map_err(|error| map_file_io_error(error, Path::new(file_path), "read"))?;
    let raw_image = RawImage::decode_from_bytes(&image_bytes, warnings)
        .map_err(|error| anyhow!("Failed to decode image {file_name}: {error}"))?;

    if raw_image.width == 0 || raw_image.height == 0 {
        bail!("Image {file_name} has invalid dimensions.");
    }

    let image_id = document.add_image(&raw_image);
    let width = Mm::from(Px(raw_image.width).into_pt(DEFAULT_IMAGE_DPI));
    let height = Mm::from(Px(raw_image.height).into_pt(DEFAULT_IMAGE_DPI));

    Ok(PdfPage::new(
        width,
        height,
        vec![Op::UseXobject {
            id: image_id,
            transform: XObjectTransform {
                dpi: Some(DEFAULT_IMAGE_DPI),
                ..Default::default()
            },
        }],
    ))
}

pub async fn pdf_to_images_payload(
    window: tauri::Window,
    file: String,
    output_dir: String,
) -> anyhow::Result<PdfToImagesResponsePayload> {
    let app_handle = window.app_handle().clone();
    let window_label = window.label().to_string();

    tokio::task::spawn_blocking(move || {
        validate_pdf_input_file(&file)?;
        let output_dir_path = PathBuf::from(&output_dir);
        ensure_directory(&output_dir_path)?;
        let pdfium = load_pdfium(&app_handle)?;
        let document = pdfium.load_pdf_from_file(&file, None).with_context(|| {
            format!("Failed to render PDF file {}.", Path::new(&file).display())
        })?;
        let total_pages = document.pages().len() as usize;

        if total_pages == 0 {
            bail!("The selected PDF does not contain any pages to export.");
        }

        emit_pdf_tools_progress(
            &app_handle,
            &window_label,
            "pdf-to-images",
            &get_base_name(&file),
            0,
            total_pages,
            "Preparing PDF pages for image export",
        )?;

        let source_stem = get_file_stem(&file, "pdf-page");
        let digits = page_number_digits(total_pages);
        let render_config = PdfRenderConfig::new().set_target_width(PDF_TO_IMAGE_RENDER_WIDTH);
        let mut generated_files = Vec::with_capacity(total_pages);

        for (index, page) in document.pages().iter().enumerate() {
            let page_number = index + 1;
            let output_path = build_pdf_image_output_path(
                &output_dir_path,
                &source_stem,
                page_number as u32,
                digits,
            );

            page.render_with_config(&render_config)
                .with_context(|| {
                    format!(
                        "Failed to render page {page_number} from {}.",
                        get_base_name(&file)
                    )
                })?
                .as_image()
                .context("Failed to convert rendered PDF page to an image.")?
                .save_with_format(&output_path, ::image::ImageFormat::Png)
                .map_err(|error| {
                    anyhow!(
                        "Failed to save page image {}: {error}",
                        output_path.display()
                    )
                })?;

            generated_files.push(output_path.to_string_lossy().into_owned());

            emit_pdf_tools_progress(
                &app_handle,
                &window_label,
                "pdf-to-images",
                &get_base_name(&file),
                page_number,
                total_pages,
                &format!("Exported page {page_number} of {total_pages}"),
            )?;
        }

        Ok(PdfToImagesResponsePayload {
            output_dir,
            generated_files,
            total_pages,
            status: "completed".into(),
            note: Some("PDF pages exported as PNG images.".into()),
        })
    })
    .await
    .context("PDF to image export worker panicked before completing.")?
}

fn validate_pdf_input_files(files: &[String], min_count: usize) -> anyhow::Result<()> {
    if files.len() < min_count {
        bail!("Select at least {min_count} PDF file(s) before starting this operation.");
    }

    for file in files {
        validate_pdf_input_file(file)?;
    }

    Ok(())
}

fn validate_pdf_input_file(file: &str) -> anyhow::Result<()> {
    if file.trim().is_empty() {
        bail!("PDF file path cannot be empty.");
    }

    let path = Path::new(file);

    if normalize_extension(path).as_deref() != Some("pdf") {
        bail!(
            "Unsupported PDF file: {}. Only .pdf files are allowed.",
            path.display()
        );
    }

    if !path.is_file() {
        bail!("PDF file not found: {}", path.display());
    }

    Ok(())
}

fn validate_image_input_files(files: &[String]) -> anyhow::Result<()> {
    if files.is_empty() {
        bail!("Select at least one image before creating a PDF.");
    }

    for file in files {
        let path = Path::new(file);

        if !matches!(
            normalize_extension(path).as_deref(),
            Some("png" | "jpg" | "jpeg" | "webp")
        ) {
            bail!(
                "Unsupported image file: {}. Allowed extensions: PNG, JPG, JPEG, WEBP.",
                path.display()
            );
        }

        if !path.is_file() {
            bail!("Image file not found: {}", path.display());
        }
    }

    Ok(())
}

fn validate_output_pdf_path(output_path: &str) -> anyhow::Result<()> {
    let trimmed = output_path.trim();

    if trimmed.is_empty() {
        bail!("Output PDF path cannot be empty.");
    }

    let output = Path::new(trimmed);

    if normalize_extension(output).as_deref() != Some("pdf") {
        bail!("Output file must use the .pdf extension.");
    }

    Ok(())
}

fn load_pdf_document(file_path: &str) -> anyhow::Result<Document> {
    let path = Path::new(file_path);

    Document::load(path)
        .with_context(|| format!("Failed to open or parse PDF file {}.", path.display()))
}

fn ensure_directory(path: &Path) -> anyhow::Result<()> {
    if path.exists() {
        if !path.is_dir() {
            bail!("Output target is not a directory: {}", path.display());
        }
        return Ok(());
    }

    fs::create_dir_all(path).map_err(|error| map_file_io_error(error, path, "create directory"))?;
    Ok(())
}

fn ensure_parent_directory(path: &Path) -> anyhow::Result<()> {
    if let Some(parent) = path.parent() {
        if !parent.as_os_str().is_empty() {
            ensure_directory(parent)?;
        }
    }

    Ok(())
}

fn build_split_output_path(
    output_dir: &Path,
    source_stem: &str,
    page_number: u32,
    digits: usize,
) -> PathBuf {
    output_dir.join(format!(
        "{source_stem}-page-{page_number:0digits$}.pdf",
        digits = digits
    ))
}

fn build_pdf_image_output_path(
    output_dir: &Path,
    source_stem: &str,
    page_number: u32,
    digits: usize,
) -> PathBuf {
    output_dir.join(format!(
        "{source_stem}-page-{page_number:0digits$}.png",
        digits = digits
    ))
}

fn page_number_digits(total_pages: usize) -> usize {
    total_pages.max(1).to_string().len()
}

fn load_pdfium(app_handle: &tauri::AppHandle) -> anyhow::Result<Pdfium> {
    let library_path = resolve_pdfium_library_path(app_handle)?;

    Pdfium::bind_to_library(&library_path)
        .or_else(|_| Pdfium::bind_to_system_library())
        .map(Pdfium::new)
        .map_err(|error| {
            anyhow!(
                "PDFium could not be loaded. Expected bundled library at {} or a system PDFium installation. {error}",
                library_path.display()
            )
        })
}

fn resolve_pdfium_library_path(app_handle: &tauri::AppHandle) -> anyhow::Result<PathBuf> {
    let subdirectory = pdfium_resource_subdirectory().ok_or_else(|| {
        anyhow!(
            "PDF to Images is not supported for this platform yet: {}-{}.",
            std::env::consts::OS,
            std::env::consts::ARCH
        )
    })?;
    let library_name = pdfium_library_file_name();
    let mut candidates = Vec::new();

    if let Ok(resource_dir) = app_handle.path().resource_dir() {
        candidates.push(
            resource_dir
                .join("pdfium")
                .join(subdirectory)
                .join(library_name),
        );
        candidates.push(
            resource_dir
                .join("resources")
                .join("pdfium")
                .join(subdirectory)
                .join(library_name),
        );
    }

    if let Ok(exe_path) = std::env::current_exe() {
        if let Some(exe_dir) = exe_path.parent() {
            candidates.push(exe_dir.join("pdfium").join(subdirectory).join(library_name));
            candidates.push(
                exe_dir
                    .join("resources")
                    .join("pdfium")
                    .join(subdirectory)
                    .join(library_name),
            );
        }
    }

    candidates.push(
        PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("resources")
            .join("pdfium")
            .join(subdirectory)
            .join(library_name),
    );

    candidates
        .into_iter()
        .find(|path| path.is_file())
        .ok_or_else(|| {
            anyhow!(
                "Bundled PDFium library was not found for {} in src-tauri/resources/pdfium/{subdirectory}.",
                std::env::consts::OS
            )
        })
}

fn pdfium_resource_subdirectory() -> Option<&'static str> {
    if cfg!(all(target_os = "windows", target_arch = "x86_64")) {
        Some("windows-x64")
    } else if cfg!(all(target_os = "linux", target_arch = "x86_64")) {
        Some("linux-x64")
    } else if cfg!(all(target_os = "macos", target_arch = "x86_64")) {
        Some("macos-x64")
    } else if cfg!(all(target_os = "macos", target_arch = "aarch64")) {
        Some("macos-arm64")
    } else {
        None
    }
}

fn pdfium_library_file_name() -> &'static str {
    if cfg!(target_os = "windows") {
        "pdfium.dll"
    } else if cfg!(target_os = "macos") {
        "libpdfium.dylib"
    } else {
        "libpdfium.so"
    }
}

fn emit_pdf_tools_progress(
    app_handle: &tauri::AppHandle,
    window_label: &str,
    operation: &str,
    current_item_name: &str,
    processed_items: usize,
    total_items: usize,
    status: &str,
) -> anyhow::Result<()> {
    let total_items = total_items.max(1);
    let payload = PdfToolsProgressPayload {
        operation: operation.into(),
        current_item_name: current_item_name.into(),
        processed_items,
        total_items,
        progress_percent: (((processed_items as f64 / total_items as f64) * 100.0).round() as u8)
            .clamp(0, 100),
        status: status.into(),
    };

    app_handle
        .emit_to(window_label, PDF_TOOLS_PROGRESS_EVENT, payload)
        .map_err(|error| anyhow!("Failed to emit PDF tools progress event: {error}"))?;

    Ok(())
}

fn normalize_extension(path: &Path) -> Option<String> {
    path.extension()
        .and_then(|value| value.to_str())
        .map(|value| value.to_ascii_lowercase())
}

fn get_base_name(path: &str) -> String {
    Path::new(path)
        .file_name()
        .and_then(|value| value.to_str())
        .map(ToOwned::to_owned)
        .unwrap_or_else(|| "file".into())
}

fn get_file_stem(path: &str, fallback: &str) -> String {
    Path::new(path)
        .file_stem()
        .and_then(|value| value.to_str())
        .filter(|value| !value.is_empty())
        .map(ToOwned::to_owned)
        .unwrap_or_else(|| fallback.into())
}

pub async fn read_pdf_metadata_payload(file: String) -> anyhow::Result<PdfMetadataPayload> {
    tokio::task::spawn_blocking(move || {
        validate_pdf_input_file(&file)?;
        let document = load_pdf_document(&file)?;
        let metadata = extract_info_dictionary(&document);

        Ok(PdfMetadataPayload {
            file_path: file,
            title: metadata.0,
            author: metadata.1,
            subject: metadata.2,
            keywords: metadata.3,
            creator: metadata.4,
            producer: metadata.5,
            creation_date: metadata.6,
            modification_date: metadata.7,
        })
    })
    .await
    .context("PDF metadata read worker panicked before completing.")?
}

pub async fn write_pdf_metadata_payload(
    payload: PdfMetadataUpdatePayload,
) -> anyhow::Result<PdfMetadataPayload> {
    tokio::task::spawn_blocking(move || {
        validate_pdf_input_file(&payload.file_path)?;
        validate_output_pdf_path(&payload.output_path)?;

        let mut document = load_pdf_document(&payload.file_path)?;

        let info_id = get_or_create_info_dictionary(&mut document)?;

        if payload.clear_existing {
            if let Ok(Object::Dictionary(ref mut dict)) = document.get_object_mut(info_id) {
                *dict = lopdf::Dictionary::new();
            }
            remove_xmp_metadata_reference(&mut document);
        }

        if let Ok(Object::Dictionary(ref mut dict)) = document.get_object_mut(info_id) {
            set_optional_metadata_field(dict, b"Title", payload.title.as_deref());
            set_optional_metadata_field(dict, b"Author", payload.author.as_deref());
            set_optional_metadata_field(dict, b"Subject", payload.subject.as_deref());
            set_optional_metadata_field(dict, b"Keywords", payload.keywords.as_deref());
            dict.set(
                "ModDate",
                Object::string_literal(current_pdf_date_string().as_str()),
            );
        }

        let output_path_buf = PathBuf::from(&payload.output_path);
        ensure_parent_directory(&output_path_buf)?;
        document.save(&output_path_buf).with_context(|| {
            format!(
                "Failed to save PDF with updated metadata to {}.",
                output_path_buf.display()
            )
        })?;

        let saved_document = load_pdf_document(&payload.output_path)?;
        let metadata = extract_info_dictionary(&saved_document);

        Ok(PdfMetadataPayload {
            file_path: payload.output_path,
            title: metadata.0,
            author: metadata.1,
            subject: metadata.2,
            keywords: metadata.3,
            creator: metadata.4,
            producer: metadata.5,
            creation_date: metadata.6,
            modification_date: metadata.7,
        })
    })
    .await
    .context("PDF metadata write worker panicked before completing.")?
}

pub async fn clear_pdf_metadata_payload(
    file: String,
    output_path: String,
) -> anyhow::Result<PdfMetadataPayload> {
    tokio::task::spawn_blocking(move || {
        validate_pdf_input_file(&file)?;
        validate_output_pdf_path(&output_path)?;

        let mut document = load_pdf_document(&file)?;

        // Clear the Info dictionary
        if let Ok(info_ref) = document.trailer.get(b"Info") {
            if let Ok(info_id) = info_ref.as_reference() {
                if let Ok(Object::Dictionary(ref mut dict)) = document.get_object_mut(info_id) {
                    *dict = lopdf::Dictionary::new();
                }
            }
        }

        remove_xmp_metadata_reference(&mut document);

        let output_path_buf = PathBuf::from(&output_path);
        ensure_parent_directory(&output_path_buf)?;
        document.save(&output_path_buf).with_context(|| {
            format!(
                "Failed to save metadata-cleared PDF to {}.",
                output_path_buf.display()
            )
        })?;

        Ok(PdfMetadataPayload {
            file_path: output_path,
            title: None,
            author: None,
            subject: None,
            keywords: None,
            creator: None,
            producer: None,
            creation_date: None,
            modification_date: None,
        })
    })
    .await
    .context("PDF metadata clear worker panicked before completing.")?
}

fn extract_info_dictionary(
    document: &Document,
) -> (
    Option<String>,
    Option<String>,
    Option<String>,
    Option<String>,
    Option<String>,
    Option<String>,
    Option<String>,
    Option<String>,
) {
    let info_dict = document
        .trailer
        .get(b"Info")
        .ok()
        .and_then(|r| r.as_reference().ok())
        .and_then(|id| document.get_object(id).ok())
        .and_then(|obj| obj.as_dict().ok());

    let dict = match info_dict {
        Some(d) => d,
        None => return (None, None, None, None, None, None, None, None),
    };

    (
        extract_dict_string(dict, b"Title"),
        extract_dict_string(dict, b"Author"),
        extract_dict_string(dict, b"Subject"),
        extract_dict_string(dict, b"Keywords"),
        extract_dict_string(dict, b"Creator"),
        extract_dict_string(dict, b"Producer"),
        extract_dict_string(dict, b"CreationDate"),
        extract_dict_string(dict, b"ModDate"),
    )
}

fn extract_dict_string(dict: &lopdf::Dictionary, key: &[u8]) -> Option<String> {
    dict.get(key)
        .ok()
        .and_then(|obj| match obj {
            Object::String(bytes, _) => {
                // Try UTF-8 first, fall back to latin-1
                String::from_utf8(bytes.clone())
                    .ok()
                    .or_else(|| Some(bytes.iter().map(|&b| b as char).collect()))
            }
            _ => None,
        })
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}

fn set_optional_metadata_field(dict: &mut lopdf::Dictionary, key: &[u8], value: Option<&str>) {
    if let Some(value) = value {
        let trimmed = value.trim();

        if trimmed.is_empty() {
            dict.remove(key);
            return;
        }

        dict.set(key, Object::string_literal(trimmed));
    }
}

fn get_or_create_info_dictionary(document: &mut Document) -> anyhow::Result<ObjectId> {
    // Try to get existing Info dictionary reference
    if let Ok(info_ref) = document.trailer.get(b"Info") {
        if let Ok(id) = info_ref.as_reference() {
            return Ok(id);
        }
    }

    // Create a new Info dictionary
    let info_dict = lopdf::Dictionary::new();
    let info_id = document.add_object(Object::Dictionary(info_dict));
    document.trailer.set("Info", Object::Reference(info_id));
    Ok(info_id)
}

fn remove_xmp_metadata_reference(document: &mut Document) {
    let metadata_id = document
        .trailer
        .get(b"Root")
        .ok()
        .and_then(|catalog_ref| catalog_ref.as_reference().ok())
        .and_then(|catalog_id| document.get_object_mut(catalog_id).ok())
        .and_then(|catalog_object| catalog_object.as_dict_mut().ok())
        .and_then(|catalog_dict| catalog_dict.remove(b"Metadata"))
        .and_then(|metadata_object| metadata_object.as_reference().ok());

    if let Some(metadata_id) = metadata_id {
        document.delete_object(metadata_id);
    }
}

fn current_pdf_date_string() -> String {
    let now = chrono::Utc::now();
    now.format("D:%Y%m%d%H%M%S+00'00'").to_string()
}

#[cfg(test)]
mod tests {
    use std::env;
    use std::io::Write;
    use std::path::Path;

    use super::*;
    use tokio::runtime::Runtime;
    use uuid::Uuid;

    #[test]
    fn validate_output_pdf_path_requires_pdf_extension() {
        let error = validate_output_pdf_path("report.txt").expect_err("non-pdf output must fail");
        assert!(error.to_string().contains(".pdf"));
    }

    #[test]
    fn build_split_output_path_formats_page_numbers() {
        let output_dir = env::temp_dir();
        let output = build_split_output_path(&output_dir, "report", 7, 4);

        assert!(output
            .file_name()
            .and_then(|value| value.to_str())
            .unwrap_or_default()
            .contains("report-page-0007.pdf"));
    }

    #[test]
    fn build_pdf_image_output_path_formats_page_numbers_as_png() {
        let output_dir = env::temp_dir();
        let output = build_pdf_image_output_path(&output_dir, "report", 12, 3);

        assert!(output
            .file_name()
            .and_then(|value| value.to_str())
            .unwrap_or_default()
            .contains("report-page-012.png"));
    }

    #[test]
    fn pdfium_resource_subdirectory_matches_supported_desktop_target() {
        let subdirectory = pdfium_resource_subdirectory();

        #[cfg(all(target_os = "windows", target_arch = "x86_64"))]
        assert_eq!(subdirectory, Some("windows-x64"));

        #[cfg(all(target_os = "linux", target_arch = "x86_64"))]
        assert_eq!(subdirectory, Some("linux-x64"));

        #[cfg(all(target_os = "macos", target_arch = "x86_64"))]
        assert_eq!(subdirectory, Some("macos-x64"));

        #[cfg(all(target_os = "macos", target_arch = "aarch64"))]
        assert_eq!(subdirectory, Some("macos-arm64"));
    }

    #[test]
    fn validate_image_input_files_rejects_invalid_extensions() {
        let error = validate_image_input_files(&["C:\\temp\\not-image.txt".into()])
            .expect_err("invalid image should fail");
        assert!(error.to_string().contains("Unsupported image file"));
    }

    #[test]
    fn read_pdf_metadata_extracts_document_info_dictionary() {
        let temp_dir = env::temp_dir().join(format!("forion-pdf-metadata-read-{}", Uuid::new_v4()));
        fs::create_dir_all(&temp_dir).expect("temp dir should be created");
        let pdf_path = create_test_pdf_with_metadata(&temp_dir, "source.pdf");

        let metadata = Runtime::new()
            .expect("tokio runtime should start")
            .block_on(read_pdf_metadata_payload(
                pdf_path.to_string_lossy().into_owned(),
            ))
            .expect("metadata should be read");

        assert_eq!(metadata.title.as_deref(), Some("Original Title"));
        assert_eq!(metadata.author.as_deref(), Some("Forion Author"));
        assert_eq!(metadata.subject.as_deref(), Some("Metadata Smoke"));
        assert_eq!(metadata.keywords.as_deref(), Some("forion, pdf, metadata"));

        let _ = fs::remove_dir_all(&temp_dir);
    }

    #[test]
    fn write_pdf_metadata_saves_copy_and_preserves_original() {
        let temp_dir = env::temp_dir().join(format!("forion-pdf-metadata-write-{}", Uuid::new_v4()));
        fs::create_dir_all(&temp_dir).expect("temp dir should be created");
        let source_path = create_test_pdf_with_metadata(&temp_dir, "source.pdf");
        let output_path = temp_dir.join("updated.pdf");

        let runtime = Runtime::new().expect("tokio runtime should start");
        let updated = runtime
            .block_on(write_pdf_metadata_payload(PdfMetadataUpdatePayload {
                file_path: source_path.to_string_lossy().into_owned(),
                output_path: output_path.to_string_lossy().into_owned(),
                title: Some("Updated Title".into()),
                author: Some("".into()),
                subject: Some("Updated Subject".into()),
                keywords: Some("forion, updated".into()),
                clear_existing: false,
            }))
            .expect("metadata copy should be saved");

        assert_eq!(updated.title.as_deref(), Some("Updated Title"));
        assert_eq!(updated.author, None);
        assert_eq!(updated.subject.as_deref(), Some("Updated Subject"));
        assert_eq!(updated.keywords.as_deref(), Some("forion, updated"));
        assert!(updated.modification_date.is_some());

        let original = runtime
            .block_on(read_pdf_metadata_payload(
                source_path.to_string_lossy().into_owned(),
            ))
            .expect("original metadata should remain readable");
        assert_eq!(original.title.as_deref(), Some("Original Title"));
        assert_eq!(original.author.as_deref(), Some("Forion Author"));

        let _ = fs::remove_dir_all(&temp_dir);
    }

    #[test]
    fn clear_pdf_metadata_removes_info_values_and_xmp_reference() {
        let temp_dir = env::temp_dir().join(format!("forion-pdf-metadata-clear-{}", Uuid::new_v4()));
        fs::create_dir_all(&temp_dir).expect("temp dir should be created");
        let source_path = create_test_pdf_with_metadata(&temp_dir, "source.pdf");
        let output_path = temp_dir.join("clean.pdf");

        let metadata = Runtime::new()
            .expect("tokio runtime should start")
            .block_on(clear_pdf_metadata_payload(
                source_path.to_string_lossy().into_owned(),
                output_path.to_string_lossy().into_owned(),
            ))
            .expect("metadata should be cleared");

        assert_eq!(metadata.title, None);
        assert_eq!(metadata.author, None);
        assert_eq!(metadata.subject, None);
        assert_eq!(metadata.keywords, None);

        let cleaned_document = Document::load(&output_path).expect("cleaned PDF should load");
        let extracted = extract_info_dictionary(&cleaned_document);
        assert_eq!(extracted.0, None);
        assert_eq!(extracted.1, None);
        assert_eq!(extracted.2, None);
        assert_eq!(extracted.3, None);

        let catalog_id = cleaned_document
            .trailer
            .get(b"Root")
            .expect("cleaned PDF should have catalog")
            .as_reference()
            .expect("catalog should be a reference");
        let catalog = cleaned_document
            .get_object(catalog_id)
            .expect("catalog object should exist")
            .as_dict()
            .expect("catalog should be a dictionary");
        assert!(catalog.get(b"Metadata").is_err());
        assert!(cleaned_document.objects.values().all(|object| {
            !matches!(
                object,
                Object::Stream(stream)
                    if stream.content == b"<x:xmpmeta>forion metadata smoke</x:xmpmeta>".to_vec()
            )
        }));

        let _ = fs::remove_dir_all(&temp_dir);
    }

    #[test]
    fn create_pdf_page_from_image_writes_a_valid_pdf() {
        let temp_dir = env::temp_dir().join(format!("forion-pdf-tools-{}", Uuid::new_v4()));
        fs::create_dir_all(&temp_dir).expect("temp dir should be created");

        let image_path = temp_dir.join("sample.png");
        let output_path = temp_dir.join("sample.pdf");

        let mut image = ::image::RgbaImage::new(4, 3);
        for (index, pixel) in image.pixels_mut().enumerate() {
            *pixel = ::image::Rgba([(index * 10) as u8, 120, 200, 255]);
        }

        ::image::DynamicImage::ImageRgba8(image)
            .save(&image_path)
            .expect("png should be saved");

        let mut document = PdfDocument::new("test-image-to-pdf");
        let mut warnings = Vec::<PdfWarnMsg>::new();
        let page = create_pdf_page_from_image(
            &mut document,
            image_path.to_string_lossy().as_ref(),
            &mut warnings,
        )
        .expect("image should decode into a PDF page");

        document.with_pages(vec![page]);

        let mut writer =
            BufWriter::new(File::create(&output_path).expect("pdf file should be created"));
        document.save_writer(&mut writer, &PdfSaveOptions::default(), &mut warnings);
        writer.flush().expect("writer should flush to disk");

        let loaded_pdf = Document::load(&output_path).expect("generated pdf should be readable");
        assert_eq!(loaded_pdf.get_pages().len(), 1);

        let _ = fs::remove_file(&image_path);
        let _ = fs::remove_file(&output_path);
        let _ = fs::remove_dir_all(&temp_dir);
    }

    #[test]
    fn bundled_pdfium_renders_pdf_page_to_png() {
        let subdirectory =
            pdfium_resource_subdirectory().expect("desktop test target should be supported");
        let library_path = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("resources")
            .join("pdfium")
            .join(subdirectory)
            .join(pdfium_library_file_name());

        assert!(
            library_path.is_file(),
            "bundled PDFium library should exist at {}",
            library_path.display()
        );

        let temp_dir = env::temp_dir().join(format!("forion-pdfium-render-{}", Uuid::new_v4()));
        fs::create_dir_all(&temp_dir).expect("temp dir should be created");

        let image_path = temp_dir.join("source.png");
        let pdf_path = temp_dir.join("source.pdf");
        let rendered_path = temp_dir.join("source-page-1.png");

        let mut image = ::image::RgbaImage::new(4, 4);
        for (index, pixel) in image.pixels_mut().enumerate() {
            *pixel = ::image::Rgba([200, (index * 8) as u8, 80, 255]);
        }

        ::image::DynamicImage::ImageRgba8(image)
            .save(&image_path)
            .expect("png should be saved");

        let mut document = PdfDocument::new("test-pdfium-render");
        let mut warnings = Vec::<PdfWarnMsg>::new();
        let page = create_pdf_page_from_image(
            &mut document,
            image_path.to_string_lossy().as_ref(),
            &mut warnings,
        )
        .expect("image should decode into a PDF page");

        document.with_pages(vec![page]);

        let mut writer =
            BufWriter::new(File::create(&pdf_path).expect("pdf file should be created"));
        document.save_writer(&mut writer, &PdfSaveOptions::default(), &mut warnings);
        writer.flush().expect("writer should flush to disk");

        let pdfium = Pdfium::bind_to_library(&library_path)
            .map(Pdfium::new)
            .expect("bundled PDFium should load");
        let pdf = pdfium
            .load_pdf_from_file(&pdf_path, None)
            .expect("generated PDF should load through PDFium");
        let render_config = PdfRenderConfig::new().set_target_width(128);

        for page in pdf.pages().iter() {
            page.render_with_config(&render_config)
                .expect("PDF page should render")
                .as_image()
                .expect("rendered page should convert to image")
                .save_with_format(&rendered_path, ::image::ImageFormat::Png)
                .expect("rendered page should save as PNG");
        }

        assert!(rendered_path.is_file(), "rendered PNG should exist");

        let _ = fs::remove_file(&image_path);
        let _ = fs::remove_file(&pdf_path);
        let _ = fs::remove_file(&rendered_path);
        let _ = fs::remove_dir_all(&temp_dir);
    }

    fn create_test_pdf_with_metadata(temp_dir: &Path, file_name: &str) -> PathBuf {
        let pdf_path = temp_dir.join(file_name);
        let mut document = PdfDocument::new("metadata-test");
        document.with_pages(vec![PdfPage::new(Mm(20.0), Mm(20.0), Vec::<Op>::new())]);

        let mut warnings = Vec::<PdfWarnMsg>::new();
        let mut writer =
            BufWriter::new(File::create(&pdf_path).expect("pdf file should be created"));
        document.save_writer(&mut writer, &PdfSaveOptions::default(), &mut warnings);
        writer.flush().expect("writer should flush to disk");

        let mut document = Document::load(&pdf_path).expect("generated PDF should load");
        let mut info = lopdf::Dictionary::new();
        info.set("Title", Object::string_literal("Original Title"));
        info.set("Author", Object::string_literal("Forion Author"));
        info.set("Subject", Object::string_literal("Metadata Smoke"));
        info.set("Keywords", Object::string_literal("forion, pdf, metadata"));
        info.set("Creator", Object::string_literal("Forion Test"));
        info.set("Producer", Object::string_literal("printpdf"));
        info.set(
            "CreationDate",
            Object::string_literal("D:20260602000000+00'00'"),
        );
        info.set("ModDate", Object::string_literal("D:20260602010000+00'00'"));
        let info_id = document.add_object(Object::Dictionary(info));
        document.trailer.set("Info", Object::Reference(info_id));

        let metadata_id = document.add_object(Object::Stream(lopdf::Stream::new(
            lopdf::Dictionary::new(),
            b"<x:xmpmeta>forion metadata smoke</x:xmpmeta>".to_vec(),
        )));
        let catalog_id = document
            .trailer
            .get(b"Root")
            .expect("generated PDF should have catalog")
            .as_reference()
            .expect("catalog should be a reference");
        if let Ok(Object::Dictionary(ref mut catalog)) = document.get_object_mut(catalog_id) {
            catalog.set("Metadata", Object::Reference(metadata_id));
        }

        document
            .save(&pdf_path)
            .expect("metadata test PDF should be saved");
        pdf_path
    }

    fn create_test_pdf_with_inherited_mediabox(
        temp_dir: &Path,
        file_name: &str,
        width: f32,
        height: f32,
    ) -> PathBuf {
        let pdf_path = temp_dir.join(file_name);
        let mut doc = Document::with_version("1.5");
        let pages_id = doc.new_object_id();
        let content_id = doc.add_object(lopdf::Stream::new(lopdf::Dictionary::new(), Vec::new()));
        let mut page_dict = lopdf::Dictionary::new();
        page_dict.set("Type", Object::Name(b"Page".to_vec()));
        page_dict.set("Parent", Object::Reference(pages_id));
        page_dict.set("Contents", Object::Reference(content_id));
        let page_id = doc.add_object(Object::Dictionary(page_dict));

        let mut pages_dict = lopdf::Dictionary::new();
        pages_dict.set("Type", Object::Name(b"Pages".to_vec()));
        pages_dict.set("Count", Object::Integer(1));
        pages_dict.set("Kids", Object::Array(vec![Object::Reference(page_id)]));
        pages_dict.set(
            "MediaBox",
            Object::Array(vec![
                Object::Real(0.0),
                Object::Real(0.0),
                Object::Real(width),
                Object::Real(height),
            ]),
        );
        doc.objects.insert(pages_id, Object::Dictionary(pages_dict));

        let mut catalog = lopdf::Dictionary::new();
        catalog.set("Type", Object::Name(b"Catalog".to_vec()));
        catalog.set("Pages", Object::Reference(pages_id));
        let catalog_id = doc.add_object(Object::Dictionary(catalog));
        doc.trailer.set("Root", Object::Reference(catalog_id));
        doc.save(&pdf_path).expect("test PDF should save");
        pdf_path
    }

    #[test]
    fn merge_pdfs_preserves_distinct_page_mediaboxes() {
        let temp_dir = env::temp_dir().join(format!("forion-pdf-merge-{}", Uuid::new_v4()));
        fs::create_dir_all(&temp_dir).expect("temp dir should be created");

        let a4_path = create_test_pdf_with_inherited_mediabox(&temp_dir, "a4.pdf", 595.0, 842.0);
        let letter_path =
            create_test_pdf_with_inherited_mediabox(&temp_dir, "letter.pdf", 612.0, 792.0);
        let merged_path = temp_dir.join("merged.pdf");

        let result = merge_pdfs_blocking(
            &[
                a4_path.to_string_lossy().into_owned(),
                letter_path.to_string_lossy().into_owned(),
            ],
            merged_path.to_string_lossy().as_ref(),
            |_, _, _, _| Ok(()),
        )
        .expect("merge should succeed");

        assert_eq!(result.total_pages, 2);

        let merged_doc = Document::load(&merged_path).expect("merged PDF should load");
        let pages = merged_doc.get_pages();
        assert_eq!(pages.len(), 2);

        let page1_id = pages[&1];
        let page2_id = pages[&2];

        let box1 = merged_doc
            .get_object(page1_id)
            .and_then(|o| o.as_dict())
            .and_then(|d| d.get(b"MediaBox"))
            .and_then(|o| o.as_array())
            .expect("page 1 should preserve MediaBox");
        let box2 = merged_doc
            .get_object(page2_id)
            .and_then(|o| o.as_dict())
            .and_then(|d| d.get(b"MediaBox"))
            .and_then(|o| o.as_array())
            .expect("page 2 should preserve MediaBox");

        let num = |obj: &Object| -> f32 {
            match obj {
                Object::Integer(v) => *v as f32,
                Object::Real(v) => *v,
                other => panic!("expected numeric MediaBox entry, got {other:?}"),
            }
        };

        assert_eq!(num(&box1[2]), 595.0);
        assert_eq!(num(&box1[3]), 842.0);
        assert_eq!(num(&box2[2]), 612.0);
        assert_eq!(num(&box2[3]), 792.0);

        let _ = fs::remove_dir_all(&temp_dir);
    }

    #[test]
    fn split_pdf_extracts_all_pages() {
        let temp_dir = env::temp_dir().join(format!("forion-pdf-split-{}", Uuid::new_v4()));
        fs::create_dir_all(&temp_dir).expect("temp dir should be created");

        let pdf1 = create_test_pdf_with_inherited_mediabox(&temp_dir, "p1.pdf", 595.0, 842.0);
        let pdf2 = create_test_pdf_with_inherited_mediabox(&temp_dir, "p2.pdf", 612.0, 792.0);
        let combined = temp_dir.join("combined.pdf");
        let split_dir = temp_dir.join("split");

        merge_pdfs_blocking(
            &[
                pdf1.to_string_lossy().into_owned(),
                pdf2.to_string_lossy().into_owned(),
            ],
            combined.to_string_lossy().as_ref(),
            |_, _, _, _| Ok(()),
        )
        .expect("combined PDF should be created");

        let split_result = split_pdf_blocking(
            combined.to_string_lossy().as_ref(),
            split_dir.to_string_lossy().as_ref(),
            None,
            None,
            |_, _, _, _| Ok(()),
        )
        .expect("split should succeed");

        assert_eq!(split_result.total_pages, 2);
        assert_eq!(split_result.processed_pages, 2);
        assert_eq!(split_result.generated_files.len(), 2);
        for generated in &split_result.generated_files {
            let doc = Document::load(generated).expect("split page should load");
            assert_eq!(doc.get_pages().len(), 1);
        }

        let _ = fs::remove_dir_all(&temp_dir);
    }

    #[test]
    fn parse_page_range_validates_bounds_deduplicates_and_rejects_bad_tokens() {
        assert_eq!(
            parse_page_range("1-3, 5, 3-4, 7-8", 10).expect("valid spec"),
            vec![1, 2, 3, 5, 4, 7, 8]
        );
        assert!(parse_page_range("", 5).is_err());
        assert!(parse_page_range("0", 5).is_err());
        assert!(parse_page_range("5-2", 5).is_err());
        assert!(parse_page_range("1-6", 5).is_err());
        assert!(parse_page_range("1,,3", 5).is_err());
        assert!(parse_page_range("abc", 5).is_err());
    }

    #[test]
    fn split_pdf_extracts_isolated_pages_and_ranges_with_inherited_resources() {
        let temp_dir = env::temp_dir().join(format!("forion-pdf-range-{}", Uuid::new_v4()));
        fs::create_dir_all(&temp_dir).expect("temp dir should be created");
        let source_path = temp_dir.join("multi.pdf");

        let mut doc = Document::with_version("1.5");
        let pages_id = doc.new_object_id();
        let font_id = doc.add_object(lopdf::Dictionary::from_iter(vec![
            ("Type", Object::Name(b"Font".to_vec())),
            ("Subtype", Object::Name(b"Type1".to_vec())),
            ("BaseFont", Object::Name(b"Helvetica".to_vec())),
        ]));
        let resources_id = doc.add_object(lopdf::Dictionary::from_iter(vec![(
            "Font",
            Object::Dictionary(lopdf::Dictionary::from_iter(vec![(
                "F1",
                Object::Reference(font_id),
            )])),
        )]));

        let mut kids = Vec::new();
        for idx in 1..=5 {
            let content = doc.add_object(lopdf::Stream::new(
                lopdf::Dictionary::new(),
                format!("BT /F1 12 Tf 10 10 Td (Page {idx}) Tj ET").into_bytes(),
            ));
            let mut page_dict = lopdf::Dictionary::new();
            page_dict.set("Type", Object::Name(b"Page".to_vec()));
            page_dict.set("Parent", Object::Reference(pages_id));
            page_dict.set("Contents", Object::Reference(content));
            let page_id = doc.add_object(Object::Dictionary(page_dict));
            kids.push(Object::Reference(page_id));
        }

        let mut pages_dict = lopdf::Dictionary::new();
        pages_dict.set("Type", Object::Name(b"Pages".to_vec()));
        pages_dict.set("Count", Object::Integer(5));
        pages_dict.set("Kids", Object::Array(kids));
        pages_dict.set(
            "MediaBox",
            Object::Array(vec![
                Object::Integer(0),
                Object::Integer(0),
                Object::Integer(595),
                Object::Integer(842),
            ]),
        );
        pages_dict.set("Resources", Object::Reference(resources_id));
        doc.objects.insert(pages_id, Object::Dictionary(pages_dict));

        let catalog_id = doc.add_object(lopdf::Dictionary::from_iter(vec![
            ("Type", Object::Name(b"Catalog".to_vec())),
            ("Pages", Object::Reference(pages_id)),
        ]));
        doc.trailer.set("Root", Object::Reference(catalog_id));
        doc.save(&source_path).expect("multi-page PDF should save");

        let source_obj_count = doc.objects.len();

        let per_page_dir = temp_dir.join("per_page");
        let per_page_res = split_pdf_blocking(
            source_path.to_string_lossy().as_ref(),
            per_page_dir.to_string_lossy().as_ref(),
            Some("per-page"),
            Some("2, 4"),
            |_, _, _, _| Ok(()),
        )
        .expect("per-page subset split should succeed");
        assert_eq!(per_page_res.generated_files.len(), 2);
        assert_eq!(per_page_res.processed_pages, 2);

        for generated in &per_page_res.generated_files {
            let split_doc = Document::load(generated).expect("split PDF should load");
            assert_eq!(split_doc.get_pages().len(), 1);
            assert!(
                split_doc.objects.len() < source_obj_count,
                "single split page should isolate reachable objects"
            );
        }

        let range_dir = temp_dir.join("extract");
        let range_res = split_pdf_blocking(
            source_path.to_string_lossy().as_ref(),
            range_dir.to_string_lossy().as_ref(),
            Some("extract-range"),
            Some("1-2, 5"),
            |_, _, _, _| Ok(()),
        )
        .expect("extract-range should succeed");
        assert_eq!(range_res.generated_files.len(), 1);
        assert_eq!(range_res.processed_pages, 3);
        let extracted_doc =
            Document::load(&range_res.generated_files[0]).expect("extracted PDF should load");
        assert_eq!(extracted_doc.get_pages().len(), 3);

        let _ = fs::remove_dir_all(&temp_dir);
    }
}
