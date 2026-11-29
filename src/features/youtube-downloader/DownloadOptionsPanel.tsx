import { Download, FolderOpen, ListPlus, RotateCcw, Square } from "lucide-react";
import { PageSection } from "@/components/common/PageSection";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Toggle } from "@/components/ui/Toggle";
import type { YtdlpFormatInfo } from "@/types/app";
import type {
  AudioContainer,
  DownloadType,
  SubtitleFormat,
  VideoContainer,
  VideoQuality,
} from "./youtube-downloader.types";
import {
  AUDIO_FORMAT_OPTIONS,
  SUBTITLE_FORMAT_OPTIONS,
  SUBTITLE_LANG_OPTIONS,
  VIDEO_FORMAT_OPTIONS,
} from "./youtube-downloader.types";
import {
  extractAvailableVideoQualities,
  validateSubtitleLanguage,
} from "./youtube-downloader.utils";

interface DownloadOptionsPanelProps {
  formats?: ReadonlyArray<YtdlpFormatInfo> | null;
  downloadType: DownloadType;
  videoQuality: VideoQuality;
  videoFormat: VideoContainer;
  audioFormat: AudioContainer;
  downloadSubtitles: boolean;
  subtitleLang: string;
  subtitleFormat: SubtitleFormat;
  outputFolder: string;
  outputFolderSource?: "custom" | "default" | "unset";
  canUseDefaultFolder?: boolean;
  filenameTemplate: string;
  disabled: boolean;
  isDownloading: boolean;
  isCompleted: boolean;
  canDownload: boolean;
  canEnqueue?: boolean;
  outputPath: string | null;
  onDownloadTypeChange: (value: DownloadType) => void;
  onVideoQualityChange: (value: VideoQuality) => void;
  onVideoFormatChange: (value: VideoContainer) => void;
  onAudioFormatChange: (value: AudioContainer) => void;
  onDownloadSubtitlesChange: (checked: boolean) => void;
  onSubtitleLangChange: (value: string) => void;
  onSubtitleFormatChange: (value: SubtitleFormat) => void;
  onFilenameTemplateChange: (value: string) => void;
  onPickFolder: () => void;
  onUseDefaultFolder?: () => void;
  onStartDownload: () => void;
  onCancelDownload: () => void;
  onAddCurrentToQueue?: () => void;
  onOpenOutputFolder: () => void;
}

const downloadTypeOptions = [
  { value: "video", label: "Video" },
  { value: "audio", label: "Audio only" },
];

export function DownloadOptionsPanel({
  formats,
  downloadType,
  videoQuality,
  videoFormat,
  audioFormat,
  downloadSubtitles,
  subtitleLang,
  subtitleFormat,
  outputFolder,
  outputFolderSource,
  canUseDefaultFolder = false,
  filenameTemplate,
  disabled,
  isDownloading,
  isCompleted,
  canDownload,
  canEnqueue = false,
  outputPath,
  onDownloadTypeChange,
  onVideoQualityChange,
  onVideoFormatChange,
  onAudioFormatChange,
  onDownloadSubtitlesChange,
  onSubtitleLangChange,
  onSubtitleFormatChange,
  onFilenameTemplateChange,
  onPickFolder,
  onUseDefaultFolder,
  onStartDownload,
  onCancelDownload,
  onAddCurrentToQueue,
  onOpenOutputFolder,
}: DownloadOptionsPanelProps) {
  const qualityOptions = extractAvailableVideoQualities(formats);
  const subtitleError =
    downloadType === "video" && downloadSubtitles
      ? validateSubtitleLanguage(subtitleLang) ?? undefined
      : undefined;

  return (
    <PageSection title="Download Options" description="Configure format, quality, subtitles, and output settings.">
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Select
            label="Download type"
            options={downloadTypeOptions}
            value={downloadType}
            onChange={(e) => onDownloadTypeChange(e.target.value as DownloadType)}
            disabled={disabled}
          />

          {downloadType === "video" ? (
            <>
              <Select
                label="Quality"
                options={qualityOptions.map((opt) => ({ value: opt.value, label: opt.label }))}
                value={videoQuality}
                onChange={(e) => onVideoQualityChange(e.target.value as VideoQuality)}
                disabled={disabled}
              />
              <Select
                label="Format"
                options={[...VIDEO_FORMAT_OPTIONS]}
                value={videoFormat}
                onChange={(e) => onVideoFormatChange(e.target.value as VideoContainer)}
                disabled={disabled}
              />
            </>
          ) : (
            <Select
              label="Audio format"
              options={[...AUDIO_FORMAT_OPTIONS]}
              value={audioFormat}
              onChange={(e) => onAudioFormatChange(e.target.value as AudioContainer)}
              disabled={disabled}
            />
          )}
        </div>

        {downloadType === "video" ? (
          <div className="space-y-2.5 rounded-lg border bg-(--surface-2) p-3">
            <Toggle
              label="Download subtitles"
              hint="Save available or auto-generated subtitles alongside the video."
              checked={downloadSubtitles}
              onCheckedChange={onDownloadSubtitlesChange}
              disabled={disabled}
              className="border-0 bg-transparent p-0"
            />

            {downloadSubtitles ? (
              <div className="space-y-2 border-t border-(--border-subtle) pt-2.5">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Input
                    label="Subtitle languages"
                    hint="Comma-separated codes such as en, id, or all."
                    placeholder="en,id"
                    value={subtitleLang}
                    onChange={(e) => onSubtitleLangChange(e.target.value)}
                    error={subtitleError}
                    disabled={disabled}
                  />
                  <Select
                    label="Subtitle format"
                    options={SUBTITLE_FORMAT_OPTIONS.map((item) => ({
                      value: item.value,
                      label: item.label,
                    }))}
                    value={subtitleFormat}
                    onChange={(e) => onSubtitleFormatChange(e.target.value as SubtitleFormat)}
                    disabled={disabled}
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {SUBTITLE_LANG_OPTIONS.map((preset) => (
                    <button
                      key={preset.value}
                      type="button"
                      onClick={() => onSubtitleLangChange(preset.value)}
                      disabled={disabled}
                      className="inline-flex min-h-11 items-center rounded-md border bg-(--surface-3) px-2.5 py-1 text-[11px] font-medium text-(--text-secondary) transition hover:border-(--border-strong) hover:text-(--text-primary) disabled:cursor-not-allowed disabled:opacity-60 lg:min-h-0"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-0 flex-1">
            <Input
              label="Output folder"
              hint={
                outputFolderSource === "default"
                  ? "Using default output folder from Settings."
                  : outputFolderSource === "custom"
                    ? "Using custom output folder for this session."
                    : "Choose where downloaded files are saved."
              }
              placeholder="Select output folder..."
              value={outputFolder}
              readOnly
            />
          </div>
          <Button
            type="button"
            variant="secondary"
            leadingIcon={FolderOpen}
            onClick={onPickFolder}
            disabled={disabled}
          >
            Browse
          </Button>
          {canUseDefaultFolder && onUseDefaultFolder ? (
            <Button
              type="button"
              variant="outline"
              leadingIcon={RotateCcw}
              onClick={onUseDefaultFolder}
              disabled={disabled}
            >
              Use default
            </Button>
          ) : null}
        </div>

        <Input
          label="Filename template"
          hint="Use yt-dlp template variables like %(title)s, %(ext)s, %(id)s"
          placeholder="%(title)s.%(ext)s"
          value={filenameTemplate}
          onChange={(e) => onFilenameTemplateChange(e.target.value)}
          disabled={disabled}
        />

        <div className="flex flex-wrap items-center gap-2 border-t border-(--border-subtle) pt-3">
          {isDownloading ? (
            <Button type="button" variant="secondary" leadingIcon={Square} onClick={onCancelDownload}>
              Cancel Download
            </Button>
          ) : (
            <Button
              type="button"
              leadingIcon={Download}
              onClick={onStartDownload}
              disabled={!canDownload || Boolean(subtitleError)}
            >
              Start Download
            </Button>
          )}

          {onAddCurrentToQueue ? (
            <Button
              type="button"
              variant="secondary"
              leadingIcon={ListPlus}
              onClick={onAddCurrentToQueue}
              disabled={!canEnqueue || disabled}
              className="min-h-11 lg:min-h-0"
            >
              Add to Queue
            </Button>
          ) : null}

          {isCompleted && outputPath ? (
            <Button type="button" variant="outline" leadingIcon={FolderOpen} onClick={onOpenOutputFolder}>
              Open Output Folder
            </Button>
          ) : null}
        </div>
      </div>
    </PageSection>
  );
}
