use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppModuleSummary {
    pub id: String,
    pub title: String,
    pub area: String,
    pub status: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppBootstrapPayload {
    pub app_name: String,
    pub version: String,
    pub backend_mode: String,
    pub platform_label: String,
    pub runtime_status: String,
    pub offline_ready: bool,
    pub modules: Vec<AppModuleSummary>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemInfoPayload {
    pub os: String,
    pub architecture: String,
    pub app_version: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalIpPayload {
    pub local_ip: String,
    pub subnet_mask: Option<String>,
    pub default_gateway: Option<String>,
    pub preferred_dns_server: Option<String>,
    pub alternate_dns_server: Option<String>,
    pub address_mode: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HashResultPayload {
    pub file_name: String,
    pub file_size: u64,
    pub md5: String,
    pub sha1: String,
    pub sha256: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HashProgressPayload {
    pub file_path: String,
    pub file_name: String,
    pub bytes_processed: u64,
    pub total_bytes: u64,
    pub progress_percent: u8,
    pub status: String,
}

#[derive(Debug, Clone, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum ImageOutputFormatPayload {
    Jpg,
    Png,
    Webp,
    Avif,
    Bmp,
    Tiff,
    Ico,
    Tga,
    Qoi,
    Pnm,
    Svg,
    Heic,
    Heif,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImageResizeOptionsPayload {
    pub enabled: bool,
    pub width: Option<u32>,
    pub height: Option<u32>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConvertImagesOptionsPayload {
    pub input_paths: Vec<String>,
    pub output_folder_path: String,
    pub output_format: ImageOutputFormatPayload,
    pub quality: Option<u8>,
    pub resize: ImageResizeOptionsPayload,
    pub compress: bool,
    #[serde(default)]
    pub strip_metadata: Option<bool>,
    #[serde(default)]
    pub strip_only: Option<bool>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImageConversionFileResultPayload {
    pub input_path: String,
    pub output_path: Option<String>,
    pub status: String,
    pub error_message: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImageConversionResponsePayload {
    pub output_folder_path: String,
    pub total_files: usize,
    pub success_count: usize,
    pub failed_count: usize,
    pub results: Vec<ImageConversionFileResultPayload>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImageConversionProgressPayload {
    pub current_file_name: String,
    pub current_file_path: String,
    pub processed_files: usize,
    pub total_files: usize,
    pub success_count: usize,
    pub failed_count: usize,
    pub progress_percent: u8,
    pub status: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DnsLookupPayload {
    pub domain: String,
    pub addresses: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PingHostPayload {
    pub host: String,
    pub reachable: bool,
    pub exit_code: Option<i32>,
    pub duration_ms: u64,
    pub summary: String,
    pub output: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PortCheckPayload {
    pub host: String,
    pub port: u16,
    pub is_open: bool,
    pub duration_ms: u64,
    pub summary: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HttpStatusPayload {
    pub url: String,
    pub final_url: String,
    pub status_code: u16,
    pub ok: bool,
    pub summary: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfMergeResponsePayload {
    pub output_path: String,
    pub merged_files: usize,
    pub total_pages: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfSplitResponsePayload {
    pub output_dir: String,
    pub generated_files: Vec<String>,
    pub total_pages: usize,
    pub processed_pages: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImageToPdfResponsePayload {
    pub output_path: String,
    pub source_files: usize,
    pub total_pages: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfToImagesResponsePayload {
    pub output_dir: String,
    pub generated_files: Vec<String>,
    pub total_pages: usize,
    pub status: String,
    pub note: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfToolsProgressPayload {
    pub operation: String,
    pub current_item_name: String,
    pub processed_items: usize,
    pub total_items: usize,
    pub progress_percent: u8,
    pub status: String,
}

// Subnet Scan models
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscoveredDevice {
    pub ip: String,
    pub mac: String,
    pub device_type: String, // "Dynamic" / "Static" / "Local"
    pub vendor: String,      // OUI vendor lookup
    pub hostname: String,    // Resolved hostname or "Unknown"
    pub is_alive: bool,      // Verified active status
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SubnetScanResponse {
    pub subnet: String,
    pub local_ip: String,
    pub devices: Vec<DiscoveredDevice>,
}

// Wi-Fi Analyzer models
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WifiNetworkBssid {
    pub bssid: String,
    pub signal: u8,
    pub channel: u32,
    pub frequency: String, // "2.4 GHz" or "5 GHz"
    pub vendor: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WifiNetwork {
    pub ssid: String,
    pub authentication: String,
    pub encryption: String,
    pub signal: u8,
    pub band: String, // "2.4 GHz" / "5 GHz" / "Mixed"
    pub bssids: Vec<WifiNetworkBssid>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ActiveWifiInterface {
    pub name: String,
    pub description: String,
    pub mac: String,
    pub state: String,
    pub ssid: String,
    pub bssid: String,
    pub signal: u8,
    pub channel: u32,
    pub receive_rate: u32,
    pub transmit_rate: u32,
    pub vendor: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfMetadataPayload {
    pub file_path: String,
    pub title: Option<String>,
    pub author: Option<String>,
    pub subject: Option<String>,
    pub keywords: Option<String>,
    pub creator: Option<String>,
    pub producer: Option<String>,
    pub creation_date: Option<String>,
    pub modification_date: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfMetadataUpdatePayload {
    pub file_path: String,
    pub output_path: String,
    pub title: Option<String>,
    pub author: Option<String>,
    pub subject: Option<String>,
    pub keywords: Option<String>,
    pub clear_existing: bool,
}

// --- YouTube Downloader (yt-dlp) ---

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YtdlpAvailabilityPayload {
    pub ytdlp_available: bool,
    pub ytdlp_version: Option<String>,
    pub ffmpeg_available: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YtdlpFormatInfo {
    pub format_id: String,
    pub extension: String,
    pub resolution: Option<String>,
    pub height: Option<u64>,
    pub fps: Option<f64>,
    pub filesize: Option<u64>,
    pub filesize_approx: Option<u64>,
    pub vcodec: Option<String>,
    pub acodec: Option<String>,
    pub abr: Option<f64>,
    pub vbr: Option<f64>,
    pub format_note: Option<String>,
    pub has_video: bool,
    pub has_audio: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YtdlpPlaylistItem {
    pub id: String,
    pub title: String,
    pub url: String,
    pub duration_string: Option<String>,
    pub uploader: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YtdlpPlaylistInfo {
    pub title: String,
    pub webpage_url: Option<String>,
    pub total_count: usize,
    pub entries: Vec<YtdlpPlaylistItem>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YtdlpVideoInfo {
    pub title: String,
    pub uploader: Option<String>,
    pub duration: Option<f64>,
    pub duration_string: Option<String>,
    pub thumbnail: Option<String>,
    pub webpage_url: Option<String>,
    pub description: Option<String>,
    pub view_count: Option<u64>,
    pub upload_date: Option<String>,
    pub formats: Vec<YtdlpFormatInfo>,
    pub is_playlist: bool,
    pub playlist_count: Option<u64>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct YtdlpDownloadOptions {
    pub url: String,
    pub download_type: String,
    pub video_quality: Option<String>,
    pub video_format: Option<String>,
    pub audio_format: Option<String>,
    pub output_folder: String,
    pub filename_template: String,
    pub download_id: String,
    #[serde(default)]
    pub download_subtitles: bool,
    pub subtitle_lang: Option<String>,
    pub subtitle_format: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YtdlpProgressPayload {
    pub download_id: String,
    pub status: String,
    pub progress_percent: f64,
    pub speed: Option<String>,
    pub eta: Option<String>,
    pub downloaded_size: Option<String>,
    pub total_size: Option<String>,
    pub message: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YtdlpDownloadResult {
    pub download_id: String,
    pub status: String,
    pub output_path: Option<String>,
    pub message: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YtdlpUpdateResult {
    pub success: bool,
    pub old_version: Option<String>,
    pub new_version: Option<String>,
    pub message: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImageExifFieldPayload {
    pub tag: String,
    pub value: String,
    pub category: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImageExifReportPayload {
    pub path: String,
    pub has_exif: bool,
    pub has_gps: bool,
    pub has_non_default_orientation: bool,
    pub summary_count: usize,
    pub fields: Vec<ImageExifFieldPayload>,
    pub note: Option<String>,
}
