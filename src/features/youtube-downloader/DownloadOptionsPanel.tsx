import { Download, FolderOpen, RotateCcw, Square } from "lucide-react";
import { PageSection } from "@/components/common/PageSection";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import type { DownloadType, VideoQuality, VideoContainer, AudioContainer } from "./youtube-downloader.types";
import {
  VIDEO_QUALITY_OPTIONS,
  VIDEO_FORMAT_OPTIONS,
  AUDIO_FORMAT_OPTIONS,
} from "./youtube-downloader.types";

interface DownloadOptionsPanelProps {
  downloadType: DownloadType;
  videoQuality: VideoQuality;
  videoFormat: VideoContainer;
  audioFormat: AudioContainer;
  outputFolder: string;
  outputFolderSource?: "custom" | "default" | "unset";
  canUseDefaultFolder?: boolean;
  filenameTemplate: string;
  disabled: boolean;
  isDownloading: boolean;
  isCompleted: boolean;
  canDownload: boolean;
  outputPath: string | null;
  onDownloadTypeChange: (value: DownloadType) => void;
  onVideoQualityChange: (value: VideoQuality) => void;
  onVideoFormatChange: (value: VideoContainer) => void;
  onAudioFormatChange: (value: AudioContainer) => void;
  onFilenameTemplateChange: (value: string) => void;
  onPickFolder: () => void;
  onUseDefaultFolder?: () => void;
  onStartDownload: () => void;
  onCancelDownload: () => void;
  onOpenOutputFolder: () => void;
}

const downloadTypeOptions = [
  { value: "video", label: "Video" },
  { value: "audio", label: "Audio only" },
];

export function DownloadOptionsPanel({
  downloadType,
  videoQuality,
  videoFormat,
  audioFormat,
  outputFolder,
  outputFolderSource,
  canUseDefaultFolder = false,
  filenameTemplate,
  disabled,
  isDownloading,
  isCompleted,
  canDownload,
  outputPath,
  onDownloadTypeChange,
  onVideoQualityChange,
  onVideoFormatChange,
  onAudioFormatChange,
  onFilenameTemplateChange,
  onPickFolder,
  onUseDefaultFolder,
  onStartDownload,
  onCancelDownload,
  onOpenOutputFolder,
}: DownloadOptionsPanelProps) {
  return (
    <PageSection title="Download Options" description="Configure format, quality, and output settings.">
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
                options={[...VIDEO_QUALITY_OPTIONS]}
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
              disabled={!canDownload}
            >
              Start Download
            </Button>
          )}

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
