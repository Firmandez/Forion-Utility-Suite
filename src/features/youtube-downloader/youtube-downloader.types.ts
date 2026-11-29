export type DownloadType = "video" | "audio";
export type VideoQuality = string;
export type VideoContainer = "mp4" | "webm" | "mkv";
export type AudioContainer = "mp3" | "m4a" | "opus" | "wav";
export type SubtitleFormat = "srt" | "vtt" | "ass" | "lrc";

export const YTDLP_PROGRESS_EVENT = "ytdlp-download-progress";
export const DEFAULT_FILENAME_TEMPLATE = "%(title)s.%(ext)s";
export const MAX_BATCH_QUEUE_ITEMS = 100;

export const VIDEO_QUALITY_OPTIONS = [
  { value: "best", label: "Best available" },
  { value: "2160", label: "4K (2160p)" },
  { value: "1440", label: "QHD (1440p)" },
  { value: "1080", label: "Full HD (1080p)" },
  { value: "720", label: "HD (720p)" },
  { value: "480", label: "SD (480p)" },
  { value: "360", label: "Low (360p)" },
] as const;

export const SUBTITLE_LANG_OPTIONS = [
  { value: "en", label: "English (en)" },
  { value: "id", label: "Indonesian (id)" },
  { value: "ja", label: "Japanese (ja)" },
  { value: "es", label: "Spanish (es)" },
  { value: "all", label: "All available (all)" },
] as const;

export const SUBTITLE_FORMAT_OPTIONS: ReadonlyArray<{
  value: SubtitleFormat;
  label: string;
}> = [
  { value: "srt", label: "SRT (.srt)" },
  { value: "vtt", label: "WebVTT (.vtt)" },
  { value: "ass", label: "ASS (.ass)" },
  { value: "lrc", label: "LRC (.lrc)" },
];

export type DownloadQueueItemStatus =
  | "pending"
  | "downloading"
  | "completed"
  | "failed"
  | "cancelled";

export interface DownloadQueueOptionsSnapshot {
  downloadType: DownloadType;
  videoQuality: VideoQuality;
  videoFormat: VideoContainer;
  audioFormat: AudioContainer;
  filenameTemplate: string;
  downloadSubtitles: boolean;
  subtitleLang: string;
  subtitleFormat: SubtitleFormat;
}

export interface DownloadQueueItem {
  id: string;
  url: string;
  title: string;
  duration?: number | null;
  status: DownloadQueueItemStatus;
  progress: number;
  speed: string;
  eta: string;
  filePath: string | null;
  error: string | null;
  optionsSnapshot: DownloadQueueOptionsSnapshot;
}

export const VIDEO_FORMAT_OPTIONS = [
  { value: "mp4", label: "MP4" },
  { value: "webm", label: "WebM" },
  { value: "mkv", label: "MKV" },
] as const;

export const AUDIO_FORMAT_OPTIONS = [
  { value: "mp3", label: "MP3" },
  { value: "m4a", label: "M4A" },
  { value: "opus", label: "Opus" },
  { value: "wav", label: "WAV" },
] as const;
