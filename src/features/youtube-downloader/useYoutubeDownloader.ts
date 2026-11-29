import { useEffect, useSyncExternalStore } from "react";
import type { AppBootstrapState } from "@/types/app";
import type {
  AudioContainer,
  DownloadType,
  SubtitleFormat,
  VideoContainer,
  VideoQuality,
} from "./youtube-downloader.types";
import {
  analyzeYoutubeUrl,
  cancelActiveQueueDownload,
  cancelYoutubeDownload,
  checkYoutubeAvailability,
  clearCompletedYoutubeQueue,
  deselectAllPlaylistEntries,
  enqueueBatchYoutubeUrls,
  enqueueCurrentYoutubeVideo,
  enqueueSelectedPlaylistEntries,
  ensureYoutubeProgressListener,
  getYoutubeDownloaderSnapshot,
  loadYoutubePlaylist,
  openYoutubeOutputFolder,
  pickYoutubeOutputFolder,
  removeYoutubeQueueItem,
  resetYoutubeDownloaderState,
  retryYoutubeQueueItem,
  selectAllPlaylistEntries,
  setYoutubeAudioFormat,
  setYoutubeBatchInput,
  setYoutubeDownloadSubtitles,
  setYoutubeDownloadType,
  setYoutubeFilenameTemplate,
  setYoutubePlaylistUrl,
  setYoutubeSubtitleFormat,
  setYoutubeSubtitleLang,
  setYoutubeUrl,
  setYoutubeVideoFormat,
  setYoutubeVideoQuality,
  startYoutubeDownload,
  startYoutubeQueue,
  subscribeYoutubeDownloader,
  togglePlaylistSelection,
  updateYoutubeDlpTool,
  useDefaultYoutubeOutputFolder,
} from "./youtube-downloader.store";

export function useYoutubeDownloader(
  bootstrap: AppBootstrapState,
  defaultOutputFolder?: string,
) {
  const isDesktopRuntime = bootstrap.source === "rust";
  const snapshot = useSyncExternalStore(
    subscribeYoutubeDownloader,
    getYoutubeDownloaderSnapshot,
    getYoutubeDownloaderSnapshot,
  );

  const trimmedCustomFolder = snapshot.customOutputFolder.trim();
  const trimmedDefaultFolder = defaultOutputFolder?.trim() || "";
  const resolvedOutputFolder = trimmedCustomFolder || trimmedDefaultFolder;
  const outputFolderSource: "custom" | "default" | "unset" = trimmedCustomFolder
    ? "custom"
    : trimmedDefaultFolder
      ? "default"
      : "unset";

  useEffect(() => {
    if (!isDesktopRuntime) return;
    ensureYoutubeProgressListener(true);
    void checkYoutubeAvailability(true, false);
  }, [isDesktopRuntime]);

  return {
    ...snapshot,
    outputFolder: resolvedOutputFolder,
    outputFolderSource,
    canUseDefaultFolder: outputFolderSource === "custom" && Boolean(trimmedDefaultFolder),
    isDesktopRuntime,
    setUrl: (value: string) => setYoutubeUrl(value),
    setDownloadType: (value: DownloadType) => setYoutubeDownloadType(value),
    setVideoQuality: (value: VideoQuality) => setYoutubeVideoQuality(value),
    setVideoFormat: (value: VideoContainer) => setYoutubeVideoFormat(value),
    setAudioFormat: (value: AudioContainer) => setYoutubeAudioFormat(value),
    setDownloadSubtitles: (checked: boolean) => setYoutubeDownloadSubtitles(checked),
    setSubtitleLang: (value: string) => setYoutubeSubtitleLang(value),
    setSubtitleFormat: (value: SubtitleFormat) => setYoutubeSubtitleFormat(value),
    setFilenameTemplate: (value: string) => setYoutubeFilenameTemplate(value),
    useDefaultOutputFolder: () => useDefaultYoutubeOutputFolder(),
    analyzeUrl: () => void analyzeYoutubeUrl(isDesktopRuntime),
    pickOutputFolder: () => void pickYoutubeOutputFolder(isDesktopRuntime),
    startDownload: () => void startYoutubeDownload(isDesktopRuntime, resolvedOutputFolder),
    cancelDownload: () => void cancelYoutubeDownload(),
    openOutputFolder: () => void openYoutubeOutputFolder(),
    resetState: () => resetYoutubeDownloaderState(),
    updateYtdlp: () => void updateYoutubeDlpTool(isDesktopRuntime),
    setBatchInput: (value: string) => setYoutubeBatchInput(value),
    setPlaylistUrl: (value: string) => setYoutubePlaylistUrl(value),
    loadPlaylist: () => void loadYoutubePlaylist(isDesktopRuntime),
    togglePlaylistEntry: (id: string) => togglePlaylistSelection(id),
    selectAllPlaylist: () => selectAllPlaylistEntries(),
    deselectAllPlaylist: () => deselectAllPlaylistEntries(),
    enqueueCurrentVideo: () => enqueueCurrentYoutubeVideo(),
    enqueueBatchUrls: () => enqueueBatchYoutubeUrls(),
    enqueueSelectedPlaylist: () => enqueueSelectedPlaylistEntries(),
    startQueue: () => void startYoutubeQueue(isDesktopRuntime, resolvedOutputFolder),
    cancelQueue: () => void cancelActiveQueueDownload(),
    retryQueueItem: (id: string) => retryYoutubeQueueItem(id),
    removeQueueItem: (id: string) => removeYoutubeQueueItem(id),
    clearCompletedQueue: () => clearCompletedYoutubeQueue(),
  };
}
