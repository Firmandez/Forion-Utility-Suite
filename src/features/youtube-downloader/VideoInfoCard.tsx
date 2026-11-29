import { ResultCard } from "@/components/common/ResultCard";
import type { YtdlpVideoInfo } from "@/types/app";
import {
  formatDuration,
  formatUploadDate,
  formatViewCount,
  getMaxVideoResolutionLabel,
} from "./youtube-downloader.utils";

interface VideoInfoCardProps {
  info: YtdlpVideoInfo;
}

export function VideoInfoCard({ info }: VideoInfoCardProps) {
  const maxResolution = getMaxVideoResolutionLabel(info.formats);
  const rows = [
    { label: "Title", value: info.title },
    ...(info.uploader ? [{ label: "Uploader", value: info.uploader }] : []),
    ...(info.duration != null ? [{ label: "Duration", value: formatDuration(info.duration) }] : []),
    ...(info.viewCount != null ? [{ label: "Views", value: formatViewCount(info.viewCount) }] : []),
    ...(info.uploadDate ? [{ label: "Uploaded", value: formatUploadDate(info.uploadDate) }] : []),
    ...(maxResolution ? [{ label: "Max resolution", value: maxResolution, mono: true }] : []),
    { label: "Formats", value: `${info.formats.length} available`, mono: true },
  ];

  return <ResultCard title="Video Information" rows={rows} />;
}
