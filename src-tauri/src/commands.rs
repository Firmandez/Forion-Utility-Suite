use crate::error::AppError;
use crate::models::{
    ActiveWifiInterface, AppBootstrapPayload, ConvertImagesOptionsPayload, DnsLookupPayload,
    HashResultPayload, HttpStatusPayload, ImageConversionResponsePayload, ImageExifReportPayload,
    ImageToPdfResponsePayload, LocalIpPayload, PdfMergeResponsePayload, PdfMetadataPayload,
    PdfMetadataUpdatePayload, PdfSplitResponsePayload, PdfToImagesResponsePayload, PingHostPayload,
    PortCheckPayload, SubnetScanResponse, SystemInfoPayload, WifiNetwork,
    YtdlpAvailabilityPayload, YtdlpDownloadOptions, YtdlpDownloadResult, YtdlpPlaylistInfo,
    YtdlpUpdateResult, YtdlpVideoInfo,
};
use crate::services::YtdlpState;
use crate::pdf_tools::{
    clear_pdf_metadata_payload, image_to_pdf_payload, merge_pdfs_payload, pdf_to_images_payload,
    read_pdf_metadata_payload, split_pdf_payload, write_pdf_metadata_payload,
};
use crate::services::{
    build_bootstrap_payload, build_local_ip_payload, build_system_info_payload,
    check_http_status_payload, check_port_payload, convert_images_payload, dns_lookup_payload,
    generate_hash_payload, inspect_image_exif_payload, ping_host_payload, save_qr_export_payload,
};

#[tauri::command]
pub async fn bootstrap_app() -> Result<AppBootstrapPayload, AppError> {
    Ok(build_bootstrap_payload().await)
}

#[tauri::command]
pub async fn get_system_info() -> Result<SystemInfoPayload, AppError> {
    Ok(build_system_info_payload().await)
}

#[tauri::command]
pub async fn get_local_ip() -> Result<LocalIpPayload, AppError> {
    build_local_ip_payload().await.map_err(Into::into)
}

#[tauri::command]
pub async fn dns_lookup(domain: String) -> Result<DnsLookupPayload, AppError> {
    dns_lookup_payload(domain).await.map_err(Into::into)
}

#[tauri::command]
pub async fn ping_host(host: String) -> Result<PingHostPayload, AppError> {
    ping_host_payload(host).await.map_err(Into::into)
}

#[tauri::command]
pub async fn check_port(host: String, port: u16) -> Result<PortCheckPayload, AppError> {
    check_port_payload(host, port).await.map_err(Into::into)
}

#[tauri::command]
pub async fn check_http_status(url: String) -> Result<HttpStatusPayload, AppError> {
    check_http_status_payload(url).await.map_err(Into::into)
}

#[tauri::command]
pub async fn merge_pdfs(
    window: tauri::Window,
    files: Vec<String>,
    output_path: String,
) -> Result<PdfMergeResponsePayload, AppError> {
    merge_pdfs_payload(window, files, output_path)
        .await
        .map_err(Into::into)
}

#[tauri::command]
pub async fn split_pdf(
    window: tauri::Window,
    file: String,
    output_dir: String,
    mode: Option<String>,
    page_range: Option<String>,
) -> Result<PdfSplitResponsePayload, AppError> {
    split_pdf_payload(window, file, output_dir, mode, page_range)
        .await
        .map_err(Into::into)
}

#[tauri::command]
pub async fn image_to_pdf(
    window: tauri::Window,
    files: Vec<String>,
    output_path: String,
) -> Result<ImageToPdfResponsePayload, AppError> {
    image_to_pdf_payload(window, files, output_path)
        .await
        .map_err(Into::into)
}

#[tauri::command]
pub async fn pdf_to_images(
    window: tauri::Window,
    file: String,
    output_dir: String,
) -> Result<PdfToImagesResponsePayload, AppError> {
    pdf_to_images_payload(window, file, output_dir)
        .await
        .map_err(Into::into)
}

#[tauri::command]
pub async fn read_pdf_metadata(file: String) -> Result<PdfMetadataPayload, AppError> {
    read_pdf_metadata_payload(file).await.map_err(Into::into)
}

#[tauri::command]
pub async fn write_pdf_metadata(
    payload: PdfMetadataUpdatePayload,
) -> Result<PdfMetadataPayload, AppError> {
    write_pdf_metadata_payload(payload)
        .await
        .map_err(Into::into)
}

#[tauri::command]
pub async fn clear_pdf_metadata(
    file: String,
    output_path: String,
) -> Result<PdfMetadataPayload, AppError> {
    clear_pdf_metadata_payload(file, output_path)
        .await
        .map_err(Into::into)
}

#[tauri::command]
pub async fn generate_hash(
    window: tauri::Window,
    file_path: String,
) -> Result<HashResultPayload, AppError> {
    generate_hash_payload(window, file_path)
        .await
        .map_err(Into::into)
}

#[tauri::command]
pub async fn convert_images(
    window: tauri::Window,
    options: ConvertImagesOptionsPayload,
) -> Result<ImageConversionResponsePayload, AppError> {
    convert_images_payload(window, options)
        .await
        .map_err(Into::into)
}

#[tauri::command]
pub async fn inspect_image_exif(path: String) -> Result<ImageExifReportPayload, AppError> {
    inspect_image_exif_payload(path).await.map_err(Into::into)
}

#[tauri::command]
pub async fn validate_text_input(value: String) -> Result<bool, AppError> {
    let trimmed = value.trim();

    if trimmed.is_empty() {
        return Err(AppError::Message("Input cannot be empty.".into()));
    }

    Ok(true)
}

#[tauri::command]
pub async fn save_qr_export(
    output_path: String,
    extension: String,
    data_base64: String,
) -> Result<String, AppError> {
    save_qr_export_payload(output_path, extension, data_base64)
        .await
        .map_err(Into::into)
}

#[tauri::command]
pub async fn scan_subnet() -> Result<SubnetScanResponse, AppError> {
    crate::services::scan_subnet_payload()
        .await
        .map_err(Into::into)
}

#[tauri::command]
pub async fn get_wifi_networks() -> Result<Vec<WifiNetwork>, AppError> {
    crate::services::get_wifi_networks_payload()
        .await
        .map_err(Into::into)
}

#[tauri::command]
pub async fn get_active_wifi_interface() -> Result<Option<ActiveWifiInterface>, AppError> {
    crate::services::get_active_wifi_interface_payload()
        .await
        .map_err(Into::into)
}

#[tauri::command]
pub fn open_external_url(url: String) -> Result<(), AppError> {
    let parsed = reqwest::Url::parse(url.trim())
        .map_err(|_| AppError::Message("Invalid external URL.".into()))?;

    if !matches!(parsed.scheme(), "http" | "https") {
        return Err(AppError::Message(
            "Only http:// and https:// URLs can be opened externally.".into(),
        ));
    }

    open::that(parsed.as_str()).map_err(|err| AppError::Message(err.to_string()))
}

#[tauri::command]
pub fn open_folder(path: String) -> Result<(), AppError> {
    let folder = std::path::Path::new(path.trim());
    if !folder.is_dir() {
        return Err(AppError::Message("Target folder does not exist.".into()));
    }

    open::that(folder).map_err(|err| AppError::Message(err.to_string()))
}

// --- YouTube Downloader (yt-dlp) ---

#[tauri::command]
pub async fn check_ytdlp_available(
    app_handle: tauri::AppHandle,
) -> Result<YtdlpAvailabilityPayload, AppError> {
    crate::services::check_ytdlp_available_payload(&app_handle)
        .await
        .map_err(Into::into)
}

#[tauri::command]
pub async fn fetch_ytdlp_info(
    app_handle: tauri::AppHandle,
    url: String,
) -> Result<YtdlpVideoInfo, AppError> {
    crate::services::fetch_ytdlp_info_payload(&app_handle, url)
        .await
        .map_err(Into::into)
}

#[tauri::command]
pub async fn fetch_ytdlp_playlist(
    app_handle: tauri::AppHandle,
    url: String,
) -> Result<YtdlpPlaylistInfo, AppError> {
    crate::services::fetch_ytdlp_playlist_payload(&app_handle, url)
        .await
        .map_err(Into::into)
}

#[tauri::command]
pub async fn start_ytdlp_download(
    window: tauri::Window,
    state: tauri::State<'_, YtdlpState>,
    options: YtdlpDownloadOptions,
) -> Result<YtdlpDownloadResult, AppError> {
    crate::services::start_ytdlp_download_payload(window, state, options)
        .await
        .map_err(Into::into)
}

#[tauri::command]
pub async fn cancel_ytdlp_download(
    state: tauri::State<'_, YtdlpState>,
    download_id: String,
) -> Result<(), AppError> {
    crate::services::cancel_ytdlp_download_payload(state, download_id)
        .await
        .map_err(Into::into)
}

#[tauri::command]
pub async fn update_ytdlp(
    app_handle: tauri::AppHandle,
) -> Result<YtdlpUpdateResult, AppError> {
    crate::services::update_ytdlp_payload(&app_handle)
        .await
        .map_err(Into::into)
}
