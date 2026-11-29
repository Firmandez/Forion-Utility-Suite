import type {
  ImageConversionToastSummary,
  ImageConverterSnapshot,
  ImageConverterValidationResult,
  ImageExportPreset,
  ImageQueueItem,
  ParsedResizeOptions,
} from "./image-converter.types";
import {
  getImageFormatDefinition,
  isSupportedImageExtension,
} from "./image-formats";

export const IMAGE_CONVERSION_PROGRESS_EVENT = "image-conversion-progress";

export const IMAGE_EXPORT_PRESETS: readonly ImageExportPreset[] = [
  {
    id: "web-optimized",
    label: "Web Optimized",
    description: "WebP lossless, 1920px max width, strip EXIF.",
    outputFormat: "webp",
    qualityInput: "82",
    resizeEnabled: true,
    resizeWidth: "1920",
    resizeHeight: "",
    compress: true,
    stripMetadata: true,
    stripOnly: false,
  },
  {
    id: "social-ready",
    label: "Social Ready",
    description: "JPEG quality 88, 2048px max width, strip EXIF.",
    outputFormat: "jpg",
    qualityInput: "88",
    resizeEnabled: true,
    resizeWidth: "2048",
    resizeHeight: "",
    compress: false,
    stripMetadata: true,
    stripOnly: false,
  },
  {
    id: "archive-lossless",
    label: "Archive Lossless",
    description: "PNG lossless compression, original dimensions.",
    outputFormat: "png",
    qualityInput: "100",
    resizeEnabled: false,
    resizeWidth: "",
    resizeHeight: "",
    compress: true,
    stripMetadata: false,
    stripOnly: false,
  },
  {
    id: "privacy-clean-only",
    label: "Privacy Clean Only",
    description: "Keep original format & pixels, strip EXIF/GPS/XMP.",
    resizeEnabled: false,
    resizeWidth: "",
    resizeHeight: "",
    compress: false,
    stripMetadata: true,
    stripOnly: true,
  },
] as const;

export function applyImageExportPreset(
  currentFormat: ImageConverterSnapshot["outputFormat"],
  preset: ImageExportPreset,
) {
  return {
    outputFormat: preset.outputFormat ?? currentFormat,
    qualityInput: preset.qualityInput ?? "88",
    resizeEnabled: preset.resizeEnabled,
    resizeWidth: preset.resizeWidth,
    resizeHeight: preset.resizeHeight,
    compress: preset.compress,
    stripMetadata: preset.stripMetadata,
    stripOnly: preset.stripOnly,
    activePresetId: preset.id,
  };
}

export function getBaseName(path: string) {
  return path.split(/[/\\]/).pop() || path;
}

export function getExtension(path: string) {
  return getBaseName(path).split(".").pop()?.toLowerCase() || "";
}

export function isSupportedImagePath(path: string) {
  return isSupportedImageExtension(getExtension(path));
}

export function deduplicateImagePaths(paths: string[]) {
  return [...new Set(paths)];
}

export function partitionImagePaths(paths: string[]) {
  const validPaths: string[] = [];
  const invalidPaths: string[] = [];

  for (const path of deduplicateImagePaths(paths)) {
    if (isSupportedImagePath(path)) {
      validPaths.push(path);
    } else {
      invalidPaths.push(path);
    }
  }

  return { validPaths, invalidPaths };
}

export function toQueueItems(paths: string[]): ImageQueueItem[] {
  return deduplicateImagePaths(paths).map((path) => ({
    path,
    fileName: getBaseName(path),
    extension: getExtension(path),
  }));
}

export function parsePositiveInteger(value: string) {
  const trimmed = value.trim();

  if (!trimmed) {
    return undefined;
  }

  const parsed = Number(trimmed);

  if (!Number.isInteger(parsed) || parsed <= 0) {
    return undefined;
  }

  return parsed;
}

export function clampQualityInput(value: string) {
  const parsed = parsePositiveInteger(value);

  if (!parsed) {
    return "88";
  }

  return String(Math.min(Math.max(parsed, 1), 100));
}

export function buildResizeOptions(
  snapshot: Pick<ImageConverterSnapshot, "resizeEnabled" | "resizeWidth" | "resizeHeight">,
): ParsedResizeOptions {
  return {
    enabled: snapshot.resizeEnabled,
    width: parsePositiveInteger(snapshot.resizeWidth),
    height: parsePositiveInteger(snapshot.resizeHeight),
  };
}

export function validateImageConversion(snapshot: ImageConverterSnapshot): ImageConverterValidationResult {
  if (snapshot.files.length === 0) {
    return {
      valid: false,
      message: "Add at least one image before running conversion.",
    };
  }

  if (!snapshot.outputFolderPath?.trim()) {
    return {
      valid: false,
      message: "Choose an output folder so result files have a clear destination.",
    };
  }

  if (snapshot.stripOnly) {
    return { valid: true };
  }

  const format = getImageFormatDefinition(snapshot.outputFormat);

  if (format.usesQuality) {
    const quality = parsePositiveInteger(snapshot.qualityInput);

    if (!quality || quality < 1 || quality > 100) {
      return {
        valid: false,
        message: `${format.label} quality must be a number from 1 to 100.`,
      };
    }
  }

  if (snapshot.resizeEnabled) {
    const resize = buildResizeOptions(snapshot);

    if (!resize.width && !resize.height) {
      return {
        valid: false,
        message: "Enter at least a width or height when resize is enabled.",
      };
    }
  }

  return { valid: true };
}

export function summarizeConversionToast(
  successCount: number,
  failedCount: number,
  totalFiles: number,
): ImageConversionToastSummary {
  if (totalFiles === 0) {
    return {
      title: "No files processed",
      description: "The conversion queue is empty, so no output was created.",
      tone: "info",
    };
  }

  if (failedCount === 0) {
    return {
      title: "Conversion finished",
      description: `${successCount} files converted to the selected format.`,
      tone: "success",
    };
  }

  if (successCount === 0) {
    return {
      title: "Conversion failed",
      description: `All ${failedCount} files failed. Check the file format or selected output folder.`,
      tone: "error",
    };
  }

  return {
    title: "Conversion finished with notes",
    description: `${successCount} files succeeded and ${failedCount} failed out of ${totalFiles} items.`,
    tone: "info",
  };
}

export function describeOutputMode(
  outputFormat: ImageConverterSnapshot["outputFormat"],
  compress: boolean,
  stripOnly = false,
) {
  if (stripOnly) {
    return "Losslessly strips EXIF, GPS, and XMP container metadata while keeping original format and pixels intact.";
  }

  const format = getImageFormatDefinition(outputFormat);

  if (format.usesCompression) {
    return compress
      ? `${format.label} will use stronger compression to reduce file size.`
      : `${format.label} will use lighter compression for faster processing.`;
  }

  return format.description;
}
