import { getCurrentWindow } from "@tauri-apps/api/window";
import { open } from "@tauri-apps/plugin-dialog";
import { notify } from "@/components/ui/Toast";
import {
  cancelYtdlpDownload,
  checkYtdlpAvailable,
  fetchYtdlpInfo,
  fetchYtdlpPlaylist,
  openFolder,
  startYtdlpDownload,
  updateYtdlp,
} from "@/lib/tauri";
import type {
  YtdlpAvailability,
  YtdlpPlaylistInfo,
  YtdlpProgressPayload,
  YtdlpStatus,
  YtdlpVideoInfo,
} from "@/types/app";
import type {
  AudioContainer,
  DownloadQueueItem,
  DownloadQueueOptionsSnapshot,
  DownloadType,
  SubtitleFormat,
  VideoContainer,
  VideoQuality,
} from "./youtube-downloader.types";
import {
  DEFAULT_FILENAME_TEMPLATE,
  MAX_BATCH_QUEUE_ITEMS,
  YTDLP_PROGRESS_EVENT,
} from "./youtube-downloader.types";
import {
  extractAvailableVideoQualities,
  isValidUrl,
  parseBatchUrls,
  validateSubtitleLanguage,
} from "./youtube-downloader.utils";

export interface YoutubeDownloaderStoreState {
  url: string;
  availability: YtdlpAvailability | null;
  videoInfo: YtdlpVideoInfo | null;
  status: YtdlpStatus;
  downloadType: DownloadType;
  videoQuality: VideoQuality;
  videoFormat: VideoContainer;
  audioFormat: AudioContainer;
  downloadSubtitles: boolean;
  subtitleLang: string;
  subtitleFormat: SubtitleFormat;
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
  batchInput: string;
  playlistUrl: string;
  playlistInfo: YtdlpPlaylistInfo | null;
  isLoadingPlaylist: boolean;
  playlistError: string | null;
  selectedPlaylistIds: string[];
  queue: DownloadQueueItem[];
  isQueueRunning: boolean;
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
  downloadSubtitles: false,
  subtitleLang: "en",
  subtitleFormat: "srt",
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
  batchInput: "",
  playlistUrl: "",
  playlistInfo: null,
  isLoadingPlaylist: false,
  playlistError: null,
  selectedPlaylistIds: [],
  queue: [],
  isQueueRunning: false,
};

const listeners = new Set<() => void>();
let activeDownloadId: string | null = null;
let activeQueueItemId: string | null = null;
let queueStopRequested = false;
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

function captureOptionsSnapshot(current: YoutubeDownloaderStoreState): DownloadQueueOptionsSnapshot {
  return {
    downloadType: current.downloadType,
    videoQuality: current.videoQuality,
    videoFormat: current.videoFormat,
    audioFormat: current.audioFormat,
    filenameTemplate: current.filenameTemplate || DEFAULT_FILENAME_TEMPLATE,
    downloadSubtitles: current.downloadType === "video" && current.downloadSubtitles,
    subtitleLang: current.subtitleLang.trim() || "en",
    subtitleFormat: current.subtitleFormat,
  };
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

        const nextQueue = activeQueueItemId
          ? current.queue.map((item) => {
              if (item.id !== activeQueueItemId) return item;
              const itemPercent =
                payload.progressPercent >= 0
                  ? Math.max(item.progress, payload.progressPercent)
                  : item.progress;
              return {
                ...item,
                progress: itemPercent,
                speed: payload.speed ?? item.speed,
                eta: payload.eta ?? item.eta,
              };
            })
          : current.queue;

        return {
          ...current,
          progressPercent: nextPercent,
          progressSpeed: payload.speed ?? current.progressSpeed,
          progressEta: payload.eta ?? current.progressEta,
          progressDownloaded: payload.downloadedSize ?? current.progressDownloaded,
          progressTotal: payload.totalSize ?? current.progressTotal,
          progressMessage: payload.message || current.progressMessage,
          logLines: nextLogLines,
          queue: nextQueue,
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

export function setYoutubeDownloadSubtitles(checked: boolean) {
  updateState((c) => ({ ...c, downloadSubtitles: checked }));
}

export function setYoutubeSubtitleLang(value: string) {
  updateState((c) => ({ ...c, subtitleLang: value }));
}

export function setYoutubeSubtitleFormat(value: SubtitleFormat) {
  updateState((c) => ({ ...c, subtitleFormat: value }));
}

export function setYoutubeFilenameTemplate(value: string) {
  updateState((c) => ({ ...c, filenameTemplate: value }));
}

export function useDefaultYoutubeOutputFolder() {
  updateState((c) => ({ ...c, customOutputFolder: "" }));
}

export function setYoutubeBatchInput(value: string) {
  updateState((c) => ({ ...c, batchInput: value }));
}

export function setYoutubePlaylistUrl(value: string) {
  updateState((c) => ({ ...c, playlistUrl: value, playlistError: null }));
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
    const availableChoices = extractAvailableVideoQualities(info.formats);
    updateState((c) => {
      const hasCurrentQuality = availableChoices.some((choice) => choice.value === c.videoQuality);
      return {
        ...c,
        videoInfo: info,
        videoQuality: hasCurrentQuality ? c.videoQuality : "best",
        status: "ready",
        errorMessage: null,
      };
    });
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
  if (state.isQueueRunning) {
    notify.error("Queue active", "Wait for or stop the active queue before starting a single download.");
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

  const snapshot = captureOptionsSnapshot(state);
  if (snapshot.downloadSubtitles) {
    const subtitleError = validateSubtitleLanguage(snapshot.subtitleLang);
    if (subtitleError) {
      notify.error("Invalid subtitle language", subtitleError);
      return;
    }
  }

  ensureYoutubeProgressListener(isDesktopRuntime);

  const downloadId = crypto.randomUUID();
  activeDownloadId = downloadId;
  activeQueueItemId = null;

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
      downloadType: snapshot.downloadType,
      videoQuality: snapshot.downloadType === "video" ? snapshot.videoQuality : null,
      videoFormat: snapshot.downloadType === "video" ? snapshot.videoFormat : null,
      audioFormat: snapshot.downloadType === "audio" ? snapshot.audioFormat : null,
      outputFolder: resolvedOutputFolder,
      filenameTemplate: snapshot.filenameTemplate,
      downloadId,
      downloadSubtitles: snapshot.downloadSubtitles,
      subtitleLang: snapshot.downloadSubtitles ? snapshot.subtitleLang : null,
      subtitleFormat: snapshot.downloadSubtitles ? snapshot.subtitleFormat : null,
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
  activeQueueItemId = null;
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

function appendQueueEntries(
  entries: Array<{ url: string; title: string; duration?: number | null }>,
): number {
  const existingUrls = new Set(
    state.queue
      .filter((item) => item.status === "pending" || item.status === "downloading")
      .map((item) => item.url),
  );
  const availableSlots = Math.max(0, MAX_BATCH_QUEUE_ITEMS - state.queue.length);
  const snapshot = captureOptionsSnapshot(state);
  const newItems: DownloadQueueItem[] = [];

  for (const entry of entries) {
    if (newItems.length >= availableSlots) break;
    if (existingUrls.has(entry.url)) continue;
    existingUrls.add(entry.url);
    newItems.push({
      id: crypto.randomUUID(),
      url: entry.url,
      title: entry.title || entry.url,
      duration: entry.duration ?? null,
      status: "pending",
      progress: 0,
      speed: "-",
      eta: "-",
      filePath: null,
      error: null,
      optionsSnapshot: snapshot,
    });
  }

  if (newItems.length > 0) {
    updateState((c) => ({
      ...c,
      queue: [...c.queue, ...newItems],
    }));
  }

  return newItems.length;
}

export function enqueueCurrentYoutubeVideo() {
  const trimmed = state.url.trim();
  if (!isValidUrl(trimmed)) {
    notify.error("Invalid URL", "Enter a valid HTTP or HTTPS video URL first.");
    return;
  }

  const added = appendQueueEntries([
    {
      url: trimmed,
      title: state.videoInfo?.title || trimmed,
      duration: state.videoInfo?.duration ?? null,
    },
  ]);

  if (added === 0) {
    notify.info("Already queued", "This URL is already pending in the queue or the queue is full.");
  } else {
    notify.success("Added to queue", state.videoInfo?.title || trimmed);
  }
}

export function enqueueBatchYoutubeUrls() {
  const { validUrls, invalidLines, cappedCount } = parseBatchUrls(state.batchInput);
  if (validUrls.length === 0) {
    notify.error(
      "No valid URLs",
      invalidLines.length > 0
        ? `Ignored ${invalidLines.length} invalid line(s). Enter HTTP or HTTPS URLs one per line.`
        : "Paste at least one HTTP or HTTPS URL.",
    );
    return;
  }

  const added = appendQueueEntries(
    validUrls.map((url) => ({
      url,
      title: url,
      duration: null,
    })),
  );

  if (added > 0) {
    updateState((c) => ({ ...c, batchInput: "" }));
    const notes: string[] = [`Added ${added} URL(s) to queue.`];
    if (invalidLines.length > 0) notes.push(`Skipped ${invalidLines.length} invalid line(s).`);
    if (cappedCount > 0) notes.push(`Capped ${cappedCount} excess entries at ${MAX_BATCH_QUEUE_ITEMS}.`);
    notify.success("Batch queued", notes.join(" "));
  } else {
    notify.info("Nothing added", "All valid URLs are already in the queue or queue limit was reached.");
  }
}

export async function loadYoutubePlaylist(isDesktopRuntime: boolean) {
  if (!isDesktopRuntime) {
    notify.error("Desktop only", "Playlist loading requires the desktop app.");
    return;
  }
  if (!isValidUrl(state.playlistUrl)) {
    updateState((c) => ({ ...c, playlistError: "Enter a valid HTTP or HTTPS playlist URL." }));
    return;
  }

  updateState((c) => ({
    ...c,
    isLoadingPlaylist: true,
    playlistError: null,
    playlistInfo: null,
    selectedPlaylistIds: [],
  }));

  try {
    const playlist = await fetchYtdlpPlaylist(state.playlistUrl);
    updateState((c) => ({
      ...c,
      isLoadingPlaylist: false,
      playlistInfo: playlist,
      selectedPlaylistIds: playlist.entries.map((entry) => entry.id),
      playlistError: null,
    }));
    notify.success("Playlist loaded", `${playlist.entries.length} entry(s) ready to select.`);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to load playlist.";
    updateState((c) => ({
      ...c,
      isLoadingPlaylist: false,
      playlistError: message,
    }));
    notify.error("Playlist failed", message);
  }
}

export function togglePlaylistSelection(entryId: string) {
  updateState((c) => {
    const exists = c.selectedPlaylistIds.includes(entryId);
    return {
      ...c,
      selectedPlaylistIds: exists
        ? c.selectedPlaylistIds.filter((id) => id !== entryId)
        : [...c.selectedPlaylistIds, entryId],
    };
  });
}

export function selectAllPlaylistEntries() {
  updateState((c) => ({
    ...c,
    selectedPlaylistIds: c.playlistInfo ? c.playlistInfo.entries.map((entry) => entry.id) : [],
  }));
}

export function deselectAllPlaylistEntries() {
  updateState((c) => ({ ...c, selectedPlaylistIds: [] }));
}

export function enqueueSelectedPlaylistEntries() {
  if (!state.playlistInfo) return;
  const selectedSet = new Set(state.selectedPlaylistIds);
  const selectedEntries = state.playlistInfo.entries.filter((entry) => selectedSet.has(entry.id));
  if (selectedEntries.length === 0) {
    notify.info("No items selected", "Select at least one playlist entry first.");
    return;
  }

  const added = appendQueueEntries(
    selectedEntries.map((entry) => ({
      url: entry.url,
      title: entry.title,
      duration: null,
    })),
  );

  if (added > 0) {
    notify.success("Playlist items queued", `Added ${added} item(s) to the download queue.`);
  } else {
    notify.info("Already queued", "Selected playlist entries are already pending in the queue.");
  }
}

export async function startYoutubeQueue(
  isDesktopRuntime: boolean,
  resolvedOutputFolder: string,
) {
  if (!isDesktopRuntime) {
    notify.error("Desktop only", "YouTube Downloader requires the desktop app.");
    return;
  }
  if (state.isQueueRunning || state.status === "downloading") {
    return;
  }
  if (!resolvedOutputFolder) {
    notify.error("No output folder", "Please select an output folder before starting the queue.");
    return;
  }
  if (!state.queue.some((item) => item.status === "pending")) {
    notify.info("No pending items", "Add pending URLs or retry failed items before starting.");
    return;
  }

  ensureYoutubeProgressListener(isDesktopRuntime);
  queueStopRequested = false;

  updateState((c) => ({
    ...c,
    isQueueRunning: true,
    errorMessage: null,
  }));

  let completedCount = 0;
  let failedCount = 0;

  while (!queueStopRequested) {
    const nextItem = state.queue.find((item) => item.status === "pending");
    if (!nextItem) break;

    const opts = nextItem.optionsSnapshot;
    if (opts.downloadSubtitles) {
      const subError = validateSubtitleLanguage(opts.subtitleLang);
      if (subError) {
        failedCount += 1;
        updateState((c) => ({
          ...c,
          queue: c.queue.map((item) =>
            item.id === nextItem.id
              ? { ...item, status: "failed", error: subError }
              : item,
          ),
        }));
        continue;
      }
    }

    const downloadId = crypto.randomUUID();
    activeDownloadId = downloadId;
    activeQueueItemId = nextItem.id;

    updateState((c) => ({
      ...c,
      downloadId,
      progressPercent: 0,
      progressSpeed: null,
      progressEta: null,
      progressDownloaded: null,
      progressTotal: null,
      progressMessage: `Queue: ${nextItem.title}`,
      queue: c.queue.map((item) =>
        item.id === nextItem.id
          ? { ...item, status: "downloading", progress: 0, speed: "-", eta: "-", error: null }
          : item,
      ),
    }));

    try {
      const result = await startYtdlpDownload({
        url: nextItem.url,
        downloadType: opts.downloadType,
        videoQuality: opts.downloadType === "video" ? opts.videoQuality : null,
        videoFormat: opts.downloadType === "video" ? opts.videoFormat : null,
        audioFormat: opts.downloadType === "audio" ? opts.audioFormat : null,
        outputFolder: resolvedOutputFolder,
        filenameTemplate: opts.filenameTemplate || DEFAULT_FILENAME_TEMPLATE,
        downloadId,
        downloadSubtitles: opts.downloadSubtitles,
        subtitleLang: opts.downloadSubtitles ? opts.subtitleLang : null,
        subtitleFormat: opts.downloadSubtitles ? opts.subtitleFormat : null,
      });

      activeDownloadId = null;
      activeQueueItemId = null;

      if (result.status === "completed") {
        completedCount += 1;
        updateState((c) => ({
          ...c,
          outputPath: result.outputPath ?? c.outputPath,
          queue: c.queue.map((item) =>
            item.id === nextItem.id
              ? {
                  ...item,
                  status: "completed",
                  progress: 100,
                  speed: "-",
                  eta: "0:00",
                  filePath: result.outputPath,
                  error: null,
                }
              : item,
          ),
        }));
      } else if (result.status === "cancelled") {
        queueStopRequested = true;
        updateState((c) => ({
          ...c,
          queue: c.queue.map((item) =>
            item.id === nextItem.id
              ? { ...item, status: "cancelled", speed: "-", eta: "-", error: "Cancelled by user." }
              : item,
          ),
        }));
      } else {
        failedCount += 1;
        updateState((c) => ({
          ...c,
          queue: c.queue.map((item) =>
            item.id === nextItem.id
              ? { ...item, status: "failed", speed: "-", eta: "-", error: result.message }
              : item,
          ),
        }));
      }
    } catch (error) {
      activeDownloadId = null;
      activeQueueItemId = null;
      failedCount += 1;
      const message = error instanceof Error ? error.message : "Download failed.";
      updateState((c) => ({
        ...c,
        queue: c.queue.map((item) =>
          item.id === nextItem.id
            ? { ...item, status: "failed", speed: "-", eta: "-", error: message }
            : item,
        ),
      }));
    }
  }

  activeDownloadId = null;
  activeQueueItemId = null;
  updateState((c) => ({
    ...c,
    isQueueRunning: false,
    downloadId: null,
  }));

  if (queueStopRequested) {
    notify.info("Queue stopped", "Remaining pending items stay queued.");
  } else {
    notify.success(
      "Queue finished",
      `${completedCount} completed${failedCount > 0 ? `, ${failedCount} failed` : ""}.`,
    );
  }
}

export async function cancelActiveQueueDownload() {
  queueStopRequested = true;
  if (!state.downloadId) return;

  try {
    await cancelYtdlpDownload(state.downloadId);
  } catch {
    // Process may already have exited
  }
}

export function retryYoutubeQueueItem(itemId: string) {
  updateState((c) => ({
    ...c,
    queue: c.queue.map((item) =>
      item.id === itemId && (item.status === "failed" || item.status === "cancelled")
        ? { ...item, status: "pending", progress: 0, speed: "-", eta: "-", error: null }
        : item,
    ),
  }));
}

export function removeYoutubeQueueItem(itemId: string) {
  updateState((c) => ({
    ...c,
    queue: c.queue.filter((item) => !(item.id === itemId && item.status !== "downloading")),
  }));
}

export function clearCompletedYoutubeQueue() {
  updateState((c) => ({
    ...c,
    queue: c.queue.filter(
      (item) => item.status !== "completed" && item.status !== "cancelled",
    ),
  }));
}
