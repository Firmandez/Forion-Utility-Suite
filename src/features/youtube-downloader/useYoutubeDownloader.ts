import { useEffect, useSyncExternalStore } from "react";
import type { AppBootstrapState } from "@/types/app";
import type {
  AudioContainer,
  DownloadType,
  VideoContainer,
  VideoQuality,
} from "./youtube-downloader.types";
import {
  analyzeYoutubeUrl,
  cancelYoutubeDownload,
  checkYoutubeAvailability,
  ensureYoutubeProgressListener,
  getYoutubeDownloaderSnapshot,
  openYoutubeOutputFolder,
  pickYoutubeOutputFolder,
  resetYoutubeDownloaderState,
  setYoutubeAudioFormat,
  setYoutubeDownloadType,
  setYoutubeFilenameTemplate,
  setYoutubeUrl,
  setYoutubeVideoFormat,
  setYoutubeVideoQuality,
  startYoutubeDownload,
  subscribeYoutubeDownloader,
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
    setFilenameTemplate: (value: string) => setYoutubeFilenameTemplate(value),
    useDefaultOutputFolder: () => useDefaultYoutubeOutputFolder(),
    analyzeUrl: () => void analyzeYoutubeUrl(isDesktopRuntime),
    pickOutputFolder: () => void pickYoutubeOutputFolder(isDesktopRuntime),
    startDownload: () => void startYoutubeDownload(isDesktopRuntime, resolvedOutputFolder),
    cancelDownload: () => void cancelYoutubeDownload(),
    openOutputFolder: () => void openYoutubeOutputFolder(),
    resetState: () => resetYoutubeDownloaderState(),
    updateYtdlp: () => void updateYoutubeDlpTool(isDesktopRuntime),
  };
}
