import { getCurrentWindow } from "@tauri-apps/api/window";
import { open } from "@tauri-apps/plugin-dialog";
import { notify } from "@/components/ui/Toast";
import {
  cancelYtdlpDownload,
  checkYtdlpAvailable,
  fetchYtdlpInfo,
  openFolder,
  startYtdlpDownload,
  updateYtdlp,
} from "@/lib/tauri";
import type {
  YtdlpAvailability,
  YtdlpProgressPayload,
  YtdlpStatus,
  YtdlpVideoInfo,
} from "@/types/app";
import type {
  AudioContainer,
  DownloadType,
  VideoContainer,
  VideoQuality,
} from "./youtube-downloader.types";
import {
  DEFAULT_FILENAME_TEMPLATE,
  YTDLP_PROGRESS_EVENT,
} from "./youtube-downloader.types";
import { isValidUrl } from "./youtube-downloader.utils";

export interface YoutubeDownloaderStoreState {
  url: string;
  availability: YtdlpAvailability | null;
  videoInfo: YtdlpVideoInfo | null;
  status: YtdlpStatus;
  downloadType: DownloadType;
  videoQuality: VideoQuality;
  videoFormat: VideoContainer;
  audioFormat: AudioContainer;
  customOutputFolder: string;
  filenameTemplate: string;
  progressPercent: number;
  progressSpeed: string | null;
  progressEta: string | null;
  progressDownloaded: string | null;
  progressTotal: string | null;
  progressMessage: string;
  logLines: string[];
  downloadId: string | null;
  outputPath: string | null;
  errorMessage: string | null;
  isUpdating: boolean;
}

const MAX_LOG_LINES = 200;

let state: YoutubeDownloaderStoreState = {
  url: "",
  availability: null,
  videoInfo: null,
  status: "idle",
  downloadType: "video",
  videoQuality: "best",
  videoFormat: "mp4",
  audioFormat: "mp3",
  customOutputFolder: "",
  filenameTemplate: DEFAULT_FILENAME_TEMPLATE,
  progressPercent: 0,
  progressSpeed: null,
  progressEta: null,
  progressDownloaded: null,
  progressTotal: null,
  progressMessage: "Waiting",
  logLines: [],
  downloadId: null,
  outputPath: null,
  errorMessage: null,
  isUpdating: false,
};

const listeners = new Set<() => void>();
let activeDownloadId: string | null = null;
let listenerInitialized = false;
let listenerInitializing = false;

function emitChange() {
  for (const listener of listeners) {
    listener();
  }
}

function updateState(
  updater: (current: YoutubeDownloaderStoreState) => YoutubeDownloaderStoreState,
) {
  state = updater(state);
  emitChange();
}

export function subscribeYoutubeDownloader(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getYoutubeDownloaderSnapshot(): YoutubeDownloaderStoreState {
  return state;
}

export function ensureYoutubeProgressListener(isDesktopRuntime: boolean) {
  if (!isDesktopRuntime || listenerInitialized || listenerInitializing) {
    return;
  }

  listenerInitializing = true;
  const tauriWindow = getCurrentWindow();

  void tauriWindow
    .listen<YtdlpProgressPayload>(YTDLP_PROGRESS_EVENT, ({ payload }) => {
      if (!activeDownloadId || payload.downloadId !== activeDownloadId) {
        return;
      }

      updateState((current) => {
        const nextLogLines =
          payload.message && payload.message.trim()
            ? [...current.logLines, payload.message].slice(-MAX_LOG_LINES)
            : current.logLines;

        const nextPercent =
          payload.progressPercent >= 0
            ? Math.max(current.progressPercent, payload.progressPercent)
            : current.progressPercent;

        return {
          ...current,
          progressPercent: nextPercent,
          progressSpeed: payload.speed ?? current.progressSpeed,
          progressEta: payload.eta ?? current.progressEta,
          progressDownloaded: payload.downloadedSize ?? current.progressDownloaded,
          progressTotal: payload.totalSize ?? current.progressTotal,
          progressMessage: payload.message || current.progressMessage,
          logLines: nextLogLines,
        };
      });
    })
    .then(() => {
      listenerInitialized = true;
    })
    .catch(() => {
      listenerInitializing = false;
    });
}

export async function checkYoutubeAvailability(isDesktopRuntime: boolean, force = false) {
  if (!isDesktopRuntime) return;
  if (!force && (state.availability !== null || state.status === "checking" || state.status === "downloading")) {
    return;
  }

  const preserveStatus = state.status === "downloading" || state.status === "analyzing";
  if (!preserveStatus) {
    updateState((c) => ({ ...c, status: "checking", errorMessage: null }));
  }

  try {
    const result = await checkYtdlpAvailable();
    updateState((c) => ({
      ...c,
      availability: result,
      status: c.status === "checking" ? "idle" : c.status,
      errorMessage: result.ytdlpAvailable
        ? null
        : "yt-dlp was not found. Please install yt-dlp or place the executable in your system PATH.",
    }));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to check yt-dlp availability.";
    updateState((c) => ({
      ...c,
      status: c.status === "checking" ? "idle" : c.status,
      errorMessage: message,
    }));
  }
}

export function setYoutubeUrl(value: string) {
  updateState((c) => ({ ...c, url: value }));
}

export function setYoutubeDownloadType(value: DownloadType) {
  updateState((c) => ({ ...c, downloadType: value }));
}

export function setYoutubeVideoQuality(value: VideoQuality) {
  updateState((c) => ({ ...c, videoQuality: value }));
}

export function setYoutubeVideoFormat(value: VideoContainer) {
  updateState((c) => ({ ...c, videoFormat: value }));
}

export function setYoutubeAudioFormat(value: AudioContainer) {
  updateState((c) => ({ ...c, audioFormat: value }));
}

export function setYoutubeFilenameTemplate(value: string) {
  updateState((c) => ({ ...c, filenameTemplate: value }));
}

export function useDefaultYoutubeOutputFolder() {
  updateState((c) => ({ ...c, customOutputFolder: "" }));
}

export async function analyzeYoutubeUrl(isDesktopRuntime: boolean) {
  if (!isDesktopRuntime) {
    notify.error("Desktop only", "YouTube Downloader requires the desktop app.");
    return;
  }
  if (!isValidUrl(state.url)) {
    notify.error("Invalid URL", "Please enter a valid HTTP or HTTPS URL.");
    return;
  }

  updateState((c) => ({
    ...c,
    status: "analyzing",
    videoInfo: null,
    errorMessage: null,
    logLines: [],
    progressPercent: 0,
    outputPath: null,
  }));

  try {
    const info = await fetchYtdlpInfo(state.url);
    updateState((c) => ({
      ...c,
      videoInfo: info,
      status: "ready",
      errorMessage: null,
    }));
    notify.success("URL analyzed", `Found: ${info.title}`);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to analyze URL.";
    updateState((c) => ({
      ...c,
      status: "idle",
      errorMessage: message,
    }));
    notify.error("Analysis failed", message);
  }
}

export async function pickYoutubeOutputFolder(isDesktopRuntime: boolean) {
  if (!isDesktopRuntime) return;

  try {
    const selected = await open({
      title: "Choose output folder",
      directory: true,
      multiple: false,
    });

    if (typeof selected === "string") {
      updateState((c) => ({ ...c, customOutputFolder: selected }));
      notify.success("Folder selected", selected);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not open folder picker.";
    notify.error("Folder selection failed", message);
  }
}

export async function startYoutubeDownload(
  isDesktopRuntime: boolean,
  resolvedOutputFolder: string,
) {
  if (!isDesktopRuntime) {
    notify.error("Desktop only", "YouTube Downloader requires the desktop app.");
    return;
  }
  if (!isValidUrl(state.url)) {
    notify.error("Invalid URL", "Please enter a valid URL before downloading.");
    return;
  }
  if (!resolvedOutputFolder) {
    notify.error("No output folder", "Please select an output folder before downloading.");
    return;
  }

  ensureYoutubeProgressListener(isDesktopRuntime);

  const downloadId = crypto.randomUUID();
  activeDownloadId = downloadId;

  updateState((c) => ({
    ...c,
    status: "downloading",
    downloadId,
    progressPercent: 0,
    progressSpeed: null,
    progressEta: null,
    progressDownloaded: null,
    progressTotal: null,
    progressMessage: "Starting download...",
    logLines: [],
    errorMessage: null,
    outputPath: null,
  }));

  try {
    const result = await startYtdlpDownload({
      url: state.url,
      downloadType: state.downloadType,
      videoQuality: state.downloadType === "video" ? state.videoQuality : null,
      videoFormat: state.downloadType === "video" ? state.videoFormat : null,
      audioFormat: state.downloadType === "audio" ? state.audioFormat : null,
      outputFolder: resolvedOutputFolder,
      filenameTemplate: state.filenameTemplate || DEFAULT_FILENAME_TEMPLATE,
      downloadId,
    });

    activeDownloadId = null;

    if (result.status === "completed") {
      updateState((c) => ({
        ...c,
        status: "completed",
        progressPercent: 100,
        progressMessage: "Download completed.",
        outputPath: result.outputPath,
      }));
      notify.success("Download completed", result.message);
    } else if (result.status === "cancelled") {
      updateState((c) => ({
        ...c,
        status: "cancelled",
        progressMessage: "Download cancelled.",
      }));
      notify.info("Download cancelled", "The download was cancelled.");
    } else {
      updateState((c) => ({
        ...c,
        status: "failed",
        errorMessage: result.message,
        progressMessage: "Download failed.",
      }));
      notify.error("Download failed", result.message);
    }
  } catch (error) {
    activeDownloadId = null;
    const message = error instanceof Error ? error.message : "Download failed.";
    updateState((c) => ({
      ...c,
      status: "failed",
      errorMessage: message,
      progressMessage: "Download failed.",
    }));
    notify.error("Download failed", message);
  }
}

export async function cancelYoutubeDownload() {
  if (!state.downloadId) return;

  try {
    await cancelYtdlpDownload(state.downloadId);
  } catch {
    // Process may already be dead
  }
}

export async function openYoutubeOutputFolder() {
  if (!state.outputPath) return;

  try {
    await openFolder(state.outputPath);
  } catch {
    notify.error("Failed to open folder", "Could not open the output folder.");
  }
}

export function resetYoutubeDownloaderState() {
  activeDownloadId = null;
  updateState((c) => ({
    ...c,
    videoInfo: null,
    status: c.availability?.ytdlpAvailable ? "idle" : c.status,
    progressPercent: 0,
    progressSpeed: null,
    progressEta: null,
    progressDownloaded: null,
    progressTotal: null,
    progressMessage: "Waiting",
    logLines: [],
    downloadId: null,
    outputPath: null,
    errorMessage: null,
  }));
}

export async function updateYoutubeDlpTool(isDesktopRuntime: boolean) {
  if (!isDesktopRuntime) return;

  updateState((c) => ({ ...c, isUpdating: true, errorMessage: null }));

  try {
    const result = await updateYtdlp();
    if (result.success) {
      notify.success("yt-dlp update", result.message);
      await checkYoutubeAvailability(isDesktopRuntime, true);
    } else {
      notify.error("yt-dlp update failed", result.message);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to update yt-dlp.";
    notify.error("Update failed", message);
  } finally {
    updateState((c) => ({ ...c, isUpdating: false }));
  }
}
