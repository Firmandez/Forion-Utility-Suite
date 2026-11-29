import type { YtdlpFormatInfo } from "@/types/app";
import {
  MAX_BATCH_QUEUE_ITEMS,
  VIDEO_QUALITY_OPTIONS,
} from "./youtube-downloader.types";

const SUBTITLE_LANG_PATTERN = /^[A-Za-z0-9_][A-Za-z0-9_-]*(?:,[A-Za-z0-9_][A-Za-z0-9_-]*)*$/;

export function isValidUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function formatDuration(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);

  if (hours > 0) {
    return `${hours}:${minutes.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
  }
  return `${minutes}:${secs.toString().padStart(2, "0")}`;
}

export function formatViewCount(count: number): string {
  if (count >= 1_000_000_000) return `${(count / 1_000_000_000).toFixed(1)}B views`;
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M views`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(1)}K views`;
  return `${count} views`;
}

export function formatUploadDate(raw: string): string {
  if (raw.length !== 8) return raw;
  const year = raw.slice(0, 4);
  const month = raw.slice(4, 6);
  const day = raw.slice(6, 8);
  return `${year}-${month}-${day}`;
}

export function formatBytes(bytes?: number | null): string | null {
  if (bytes == null || !Number.isFinite(bytes) || bytes <= 0) return null;
  if (bytes >= 1_073_741_824) return `${(bytes / 1_073_741_824).toFixed(1)} GB`;
  if (bytes >= 1_048_576) return `${(bytes / 1_048_576).toFixed(1)} MB`;
  if (bytes >= 1_024) return `${(bytes / 1_024).toFixed(0)} KB`;
  return `${Math.round(bytes)} B`;
}

export function parseFormatHeight(format: Pick<YtdlpFormatInfo, "height" | "resolution">): number | null {
  if (typeof format.height === "number" && Number.isFinite(format.height) && format.height > 0) {
    return Math.round(format.height);
  }
  if (!format.resolution) return null;

  const dimMatch = format.resolution.match(/\b\d{2,5}x(\d{2,5})\b/i);
  if (dimMatch) {
    const parsed = Number(dimMatch[1]);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }

  const pMatch = format.resolution.match(/\b(\d{2,5})p\b/i);
  if (pMatch) {
    const parsed = Number(pMatch[1]);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }

  return null;
}

const KNOWN_HEIGHT_LABELS: Record<number, string> = {
  2160: "4K (2160p)",
  1440: "QHD (1440p)",
  1080: "Full HD (1080p)",
  720: "HD (720p)",
  480: "SD (480p)",
  360: "Low (360p)",
};

export interface VideoQualityChoice {
  value: string;
  label: string;
  sizeHint?: string;
}

export function extractAvailableVideoQualities(
  formats?: ReadonlyArray<YtdlpFormatInfo> | null,
): VideoQualityChoice[] {
  if (!formats || formats.length === 0) {
    return VIDEO_QUALITY_OPTIONS.map((opt) => ({ ...opt }));
  }

  const byHeight = new Map<number, number | null>();
  for (const fmt of formats) {
    if (fmt.vcodec === "none") continue;
    const height = parseFormatHeight(fmt);
    if (!height || height < 144) continue;

    const currentMaxSize = byHeight.get(height) ?? null;
    const nextSize = fmt.filesize != null && fmt.filesize > 0 ? fmt.filesize : null;
    if (currentMaxSize == null || (nextSize != null && nextSize > currentMaxSize)) {
      byHeight.set(height, nextSize);
    }
  }

  if (byHeight.size === 0) {
    return VIDEO_QUALITY_OPTIONS.map((opt) => ({ ...opt }));
  }

  const sortedHeights = [...byHeight.keys()].sort((a, b) => b - a);
  return [
    { value: "best", label: "Best available" },
    ...sortedHeights.map((height) => {
      const baseLabel = KNOWN_HEIGHT_LABELS[height] ?? `${height}p`;
      const sizeHint = formatBytes(byHeight.get(height)) ?? undefined;
      return {
        value: String(height),
        label: sizeHint ? `${baseLabel} (~${sizeHint})` : baseLabel,
        sizeHint,
      };
    }),
  ];
}

export function getMaxVideoResolutionLabel(
  formats?: ReadonlyArray<YtdlpFormatInfo> | null,
): string | null {
  if (!formats || formats.length === 0) return null;
  let maxHeight = 0;
  for (const fmt of formats) {
    if (fmt.vcodec === "none") continue;
    const height = parseFormatHeight(fmt);
    if (height && height > maxHeight) {
      maxHeight = height;
    }
  }
  if (maxHeight === 0) return null;
  return KNOWN_HEIGHT_LABELS[maxHeight] ?? `${maxHeight}p`;
}

export function parseBatchUrls(raw: string): {
  validUrls: string[];
  invalidLines: string[];
  cappedCount: number;
} {
  const seen = new Set<string>();
  const allValid: string[] = [];
  const invalidLines: string[] = [];

  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (!isValidUrl(trimmed)) {
      invalidLines.push(trimmed);
      continue;
    }
    if (!seen.has(trimmed)) {
      seen.add(trimmed);
      allValid.push(trimmed);
    }
  }

  const validUrls = allValid.slice(0, MAX_BATCH_QUEUE_ITEMS);
  const cappedCount = Math.max(0, allValid.length - validUrls.length);
  return { validUrls, invalidLines, cappedCount };
}

export function validateSubtitleLanguage(lang: string): string | null {
  const trimmed = lang.trim();
  if (!trimmed) {
    return "Enter a subtitle language code (for example en, id, or all).";
  }
  if (trimmed.length > 32) {
    return "Subtitle language filter must be 32 characters or fewer.";
  }
  if (!SUBTITLE_LANG_PATTERN.test(trimmed)) {
    return "Use comma-separated language codes like en, id, or zh-Hans.";
  }
  return null;
}
