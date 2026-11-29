import {
  Link,
  Search,
  RotateCcw,
  RefreshCw,
  AlertTriangle,
  Info,
} from "lucide-react";
import { useOutletContext } from "react-router-dom";
import { useShell } from "@/app/providers/ShellProvider";
import { DesktopOnlyBanner } from "@/components/common/DesktopOnlyBanner";
import { EmptyState } from "@/components/common/EmptyState";
import { ErrorBanner } from "@/components/common/ErrorBanner";
import { PageSection } from "@/components/common/PageSection";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import type { AppBootstrapState } from "@/types/app";
import { BatchQueuePanel } from "./BatchQueuePanel";
import { DownloadOptionsPanel } from "./DownloadOptionsPanel";
import { DownloadProgressPanel } from "./DownloadProgressPanel";
import { VideoInfoCard } from "./VideoInfoCard";
import { useYoutubeDownloader } from "./useYoutubeDownloader";
import { isValidUrl } from "./youtube-downloader.utils";

export function YoutubeDownloaderWorkspace() {
  const bootstrap = useOutletContext<AppBootstrapState>();
  const { defaultOutputFolder } = useShell();
  const dl = useYoutubeDownloader(bootstrap, defaultOutputFolder);

  const isAnalyzing = dl.status === "analyzing";
  const isDownloading = dl.status === "downloading";
  const isCompleted = dl.status === "completed";
  const isBusy = isAnalyzing || isDownloading || dl.isQueueRunning;
  const ytdlpReady = Boolean(dl.availability?.ytdlpAvailable);
  const canAnalyze = isValidUrl(dl.url) && !isBusy && ytdlpReady;
  const canDownload = Boolean(dl.videoInfo && dl.outputFolder && !isBusy && ytdlpReady);
  const canEnqueueCurrent = isValidUrl(dl.url) && !isBusy;

  return (
    <div className="space-y-4">
      {!dl.isDesktopRuntime && <DesktopOnlyBanner featureName="YouTube Downloader" />}

      {/* Availability warnings */}
      {dl.availability && !dl.availability.ytdlpAvailable && (
        <ErrorBanner
          title="yt-dlp not found"
          message="yt-dlp was not found. Please install yt-dlp or place the executable in your system PATH."
          icon={AlertTriangle}
        />
      )}

      {dl.availability?.ytdlpAvailable && !dl.availability.ffmpegAvailable && (
        <div
          className="rounded-xl border p-3"
          style={{
            backgroundColor: "var(--status-warn-bg)",
            borderColor: "var(--status-warn-border)",
          }}
        >
          <div className="flex items-start gap-3">
            <Info className="mt-0.5 size-5 shrink-0" style={{ color: "var(--status-warn-text)" }} />
            <div>
              <div className="text-sm font-semibold text-(--text-primary)">ffmpeg not found</div>
              <div className="mt-1 text-sm leading-5" style={{ color: "var(--status-warn-text)" }}>
                ffmpeg was not found. Some video merge or audio conversion features may not work.
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Version & Update bar */}
      {dl.availability?.ytdlpAvailable && (
        <div className="surface-panel flex flex-wrap items-center justify-between gap-3 p-3">
          <div className="flex items-center gap-2 text-xs text-(--text-secondary)">
            <span>yt-dlp</span>
            <span className="rounded-md bg-(--surface-3) px-1.5 py-0.5 font-mono text-[11px] text-(--text-primary)">
              {dl.availability.ytdlpVersion ?? "unknown"}
            </span>
            {dl.availability.ffmpegAvailable && (
              <>
                <span className="text-(--text-muted)">·</span>
                <span>ffmpeg available</span>
              </>
            )}
          </div>
          <Button
            variant="outline"
            size="sm"
            leadingIcon={RefreshCw}
            onClick={dl.updateYtdlp}
            loading={dl.isUpdating}
            disabled={dl.isUpdating || isDownloading || dl.isQueueRunning}
          >
            Update yt-dlp
          </Button>
        </div>
      )}

      <div className="grid items-start gap-4 xl:grid-cols-[1.05fr_0.95fr]">
        {/* Left column: URL + Options */}
        <div className="space-y-4">
          <PageSection title="URL Input" description="Paste a video URL and analyze it.">
            <form
              className="space-y-3"
              onSubmit={(event) => {
                event.preventDefault();
                if (canAnalyze) {
                  dl.analyzeUrl();
                }
              }}
            >
              <Input
                label="Video URL"
                placeholder="https://www.youtube.com/watch?v=..."
                value={dl.url}
                onChange={(e) => dl.setUrl(e.target.value)}
                icon={Link}
                disabled={isDownloading || dl.isQueueRunning}
              />

              <div className="flex flex-wrap gap-2">
                <Button
                  type="submit"
                  leadingIcon={Search}
                  loading={isAnalyzing}
                  disabled={!canAnalyze}
                >
                  Analyze URL
                </Button>
                {dl.videoInfo && !isDownloading && !dl.isQueueRunning && (
                  <Button type="button" variant="outline" leadingIcon={RotateCcw} onClick={dl.resetState}>
                    Reset
                  </Button>
                )}
              </div>
            </form>
          </PageSection>

          <DownloadOptionsPanel
            formats={dl.videoInfo?.formats}
            downloadType={dl.downloadType}
            videoQuality={dl.videoQuality}
            videoFormat={dl.videoFormat}
            audioFormat={dl.audioFormat}
            downloadSubtitles={dl.downloadSubtitles}
            subtitleLang={dl.subtitleLang}
            subtitleFormat={dl.subtitleFormat}
            outputFolder={dl.outputFolder}
            outputFolderSource={dl.outputFolderSource}
            canUseDefaultFolder={dl.canUseDefaultFolder}
            filenameTemplate={dl.filenameTemplate}
            disabled={isDownloading || dl.isQueueRunning}
            isDownloading={isDownloading}
            isCompleted={isCompleted}
            canDownload={canDownload}
            canEnqueue={canEnqueueCurrent}
            outputPath={dl.outputPath}
            onDownloadTypeChange={dl.setDownloadType}
            onVideoQualityChange={dl.setVideoQuality}
            onVideoFormatChange={dl.setVideoFormat}
            onAudioFormatChange={dl.setAudioFormat}
            onDownloadSubtitlesChange={dl.setDownloadSubtitles}
            onSubtitleLangChange={dl.setSubtitleLang}
            onSubtitleFormatChange={dl.setSubtitleFormat}
            onFilenameTemplateChange={dl.setFilenameTemplate}
            onPickFolder={dl.pickOutputFolder}
            onUseDefaultFolder={dl.useDefaultOutputFolder}
            onStartDownload={dl.startDownload}
            onCancelDownload={dl.cancelDownload}
            onAddCurrentToQueue={dl.enqueueCurrentVideo}
            onOpenOutputFolder={dl.openOutputFolder}
          />
        </div>

        {/* Right column: Info + Progress */}
        <div className="space-y-4">
          {dl.videoInfo ? (
            <PageSection title="Media Info" description="Details about the analyzed URL.">
              <VideoInfoCard info={dl.videoInfo} />
            </PageSection>
          ) : (
            <PageSection title="Media Info" description="Analyze a URL to see video details.">
              <EmptyState
                icon={Search}
                title="No media analyzed yet"
                description="Paste a URL and click Analyze to fetch video information."
              />
            </PageSection>
          )}

          {(isDownloading ||
            dl.isQueueRunning ||
            isCompleted ||
            dl.status === "failed" ||
            dl.status === "cancelled" ||
            dl.logLines.length > 0) && (
            <DownloadProgressPanel
              status={dl.isQueueRunning ? "downloading" : dl.status}
              progressPercent={dl.progressPercent}
              speed={dl.progressSpeed}
              eta={dl.progressEta}
              downloaded={dl.progressDownloaded}
              total={dl.progressTotal}
              message={dl.progressMessage}
              logLines={dl.logLines}
            />
          )}

          {dl.errorMessage && dl.status !== "checking" && (
            <ErrorBanner title="Error" message={dl.errorMessage} icon={AlertTriangle} />
          )}
        </div>
      </div>

      <BatchQueuePanel
        batchInput={dl.batchInput}
        playlistUrl={dl.playlistUrl}
        playlistInfo={dl.playlistInfo}
        isLoadingPlaylist={dl.isLoadingPlaylist}
        playlistError={dl.playlistError}
        selectedPlaylistIds={dl.selectedPlaylistIds}
        queue={dl.queue}
        isQueueRunning={dl.isQueueRunning}
        isSingleDownloading={isDownloading}
        ytdlpAvailable={ytdlpReady}
        outputFolder={dl.outputFolder}
        onBatchInputChange={dl.setBatchInput}
        onPlaylistUrlChange={dl.setPlaylistUrl}
        onEnqueueBatchUrls={dl.enqueueBatchUrls}
        onLoadPlaylist={dl.loadPlaylist}
        onTogglePlaylistEntry={dl.togglePlaylistEntry}
        onSelectAllPlaylist={dl.selectAllPlaylist}
        onDeselectAllPlaylist={dl.deselectAllPlaylist}
        onEnqueueSelectedPlaylist={dl.enqueueSelectedPlaylist}
        onStartQueue={dl.startQueue}
        onCancelQueue={dl.cancelQueue}
        onRetryItem={dl.retryQueueItem}
        onRemoveItem={dl.removeQueueItem}
        onClearCompleted={dl.clearCompletedQueue}
      />

      {/* Legal disclaimer */}
      <p className="text-center text-[11px] leading-4 text-(--text-muted)">
        Only download content that you own or have permission to download.
      </p>
    </div>
  );
}
