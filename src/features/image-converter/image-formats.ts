import type { ImageOutputFormat, SelectOption } from "@/types/app";

export type ImageFormatPlatform = "all" | "windows";
export type RuntimePlatform = "windows" | "linux" | "macos";

export interface ImageFormatDefinition {
  value: ImageOutputFormat;
  label: string;
  extensions: readonly string[];
  platform: ImageFormatPlatform;
  usesQuality: boolean;
  usesCompression: boolean;
  qualityLabel?: string;
  description: string;
  isOutput?: boolean;
}

export const IMAGE_FORMATS: readonly ImageFormatDefinition[] = [
  { value: "jpg", label: "JPG", extensions: ["jpg", "jpeg", "jfif"], platform: "all", usesQuality: true, usesCompression: false, qualityLabel: "JPG quality", description: "Compact photographic output without transparency." },
  { value: "png", label: "PNG", extensions: ["png"], platform: "all", usesQuality: false, usesCompression: true, description: "Lossless output with transparency." },
  { value: "webp", label: "WebP", extensions: ["webp"], platform: "all", usesQuality: false, usesCompression: false, description: "Modern lossless web image output." },
  { value: "avif", label: "AVIF", extensions: ["avif"], platform: "all", usesQuality: true, usesCompression: false, qualityLabel: "AVIF quality", description: "Modern high-compression photographic output." },
  { value: "bmp", label: "BMP", extensions: ["bmp"], platform: "all", usesQuality: false, usesCompression: false, description: "Widely compatible bitmap output." },
  { value: "tiff", label: "TIFF", extensions: ["tif", "tiff"], platform: "all", usesQuality: false, usesCompression: false, description: "Lossless archival and publishing output." },
  { value: "ico", label: "ICO", extensions: ["ico"], platform: "all", usesQuality: false, usesCompression: false, description: "Single-image Windows icon output." },
  { value: "tga", label: "TGA", extensions: ["tga"], platform: "all", usesQuality: false, usesCompression: false, description: "Targa bitmap output with alpha support." },
  { value: "qoi", label: "QOI", extensions: ["qoi"], platform: "all", usesQuality: false, usesCompression: false, description: "Fast lossless Quite OK Image output." },
  { value: "pnm", label: "PNM", extensions: ["pnm", "pbm", "pgm", "ppm", "pam"], platform: "all", usesQuality: false, usesCompression: false, description: "Portable anymap output." },
  { value: "svg", label: "SVG wrapper", extensions: ["svg"], platform: "all", usesQuality: false, usesCompression: false, description: "SVG document containing an embedded PNG." },
  { value: "heic", label: "HEIC", extensions: ["heic"], platform: "windows", usesQuality: true, usesCompression: false, qualityLabel: "HEIC quality", description: "HEVC-based high-efficiency image output on Windows.", isOutput: false },
  { value: "heif", label: "HEIF", extensions: ["heif", "hif"], platform: "windows", usesQuality: true, usesCompression: false, qualityLabel: "HEIF quality", description: "High-efficiency image container output on Windows.", isOutput: false },
] as const;

export const SUPPORTED_IMAGE_EXTENSIONS = [...new Set(IMAGE_FORMATS.flatMap((format) => format.extensions))];

export function isSupportedImageExtension(extension: string) {
  return SUPPORTED_IMAGE_EXTENSIONS.includes(extension.toLowerCase());
}

export function getAvailableImageFormats(platform: RuntimePlatform) {
  return IMAGE_FORMATS.filter((format) => format.platform === "all" || platform === "windows");
}

export function getImageFormatDefinition(value: ImageOutputFormat) {
  return IMAGE_FORMATS.find((format) => format.value === value) ?? IMAGE_FORMATS[0];
}

export function getImageOutputFormatOptions(platform: RuntimePlatform): SelectOption[] {
  return getAvailableImageFormats(platform)
    .filter((format) => format.isOutput !== false)
    .map(({ value, label }) => ({ value, label }));
}

export function describeAcceptedImageFormats(platform: RuntimePlatform) {
  return getAvailableImageFormats(platform).map((format) => format.label).join(", ");
}

export function inferRuntimePlatform(platformLabel: string): RuntimePlatform {
  const normalized = platformLabel.toLowerCase();

  if (normalized.includes("windows")) {
    return "windows";
  }

  if (normalized.includes("mac")) {
    return "macos";
  }

  return "linux";
}
