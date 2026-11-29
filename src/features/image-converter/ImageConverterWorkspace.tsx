import {
  AlertTriangle,
  ArrowRightLeft,
  FolderOpen,
  Gauge,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import { useOutletContext } from "react-router-dom";
import { useShell } from "@/app/providers/ShellProvider";
import { DesktopOnlyBanner } from "@/components/common/DesktopOnlyBanner";
import { EmptyState } from "@/components/common/EmptyState";
import { ErrorBanner } from "@/components/common/ErrorBanner";
import { PageSection } from "@/components/common/PageSection";
import { ResultCard } from "@/components/common/ResultCard";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { Select } from "@/components/ui/Select";
import { Toggle } from "@/components/ui/Toggle";
import { cn, truncateMiddle } from "@/lib/utils";
import type { AppBootstrapState, ImageOutputFormat } from "@/types/app";
import { ImageBatchDropZone } from "./ImageBatchDropZone";
import { ImageConversionResultList } from "./ImageConversionResultList";
import {
  getImageFormatDefinition,
  getImageOutputFormatOptions,
} from "./image-formats";
import { getBaseName, IMAGE_EXPORT_PRESETS } from "./image-converter.utils";
import { useImageConverter } from "./useImageConverter";

export function ImageConverterWorkspace() {
  const bootstrap = useOutletContext<AppBootstrapState>();
  const { defaultOutputFolder } = useShell();
  const {
    files,
    outputFolderPath,
    outputFolderSource,
    outputFormat,
    qualityInput,
    resizeEnabled,
    resizeWidth,
    resizeHeight,
    compress,
    stripMetadata,
    stripOnly,
    activePresetId,
    status,
    progressPercent,
    progressStatus,
    currentFileName,
    isWindowDragActive,
    response,
    errorMessage,
    inspectedPath,
    exifStatus,
    exifReport,
    exifError,
    isDesktopRuntime,
    runtimePlatform,
    acceptedFormatsDescription,
    outputModeDescription,
    pickImages,
    pickOutputFolder,
    removeFile,
    clearQueue,
    applyPreset,
    updateOutputFormat,
    updateQualityInput,
    normalizeQualityInput,
    updateResizeEnabled,
    updateResizeWidth,
    updateResizeHeight,
    updateCompress,
    updateStripMetadata,
    updateStripOnly,
    inspectFileExif,
    clearExifInspector,
    copyOutputPath,
    runConversion,
  } = useImageConverter(bootstrap, defaultOutputFolder);
  const selectedFormat = getImageFormatDefinition(outputFormat);
  const imageOutputFormatOptions = getImageOutputFormatOptions(runtimePlatform);

  const summaryRows = response
    ? [
        { label: "Output folder", value: outputFolderPath ?? response.outputFolderPath },
        { label: "Total files", value: String(response.totalFiles), mono: true },
        { label: "Succeeded", value: String(response.successCount), mono: true },
        { label: "Failed", value: String(response.failedCount), mono: true },
      ]
    : [
        { label: "Queue size", value: String(files.length), mono: true },
        { label: "Mode", value: stripOnly ? "Privacy Clean Only" : `${outputFormat.toUpperCase()} Conversion` },
        { label: "Resize", value: !stripOnly && resizeEnabled ? "Enabled" : "Disabled" },
        { label: "Strip EXIF", value: stripOnly || stripMetadata ? "Enabled" : "Disabled" },
      ];

  return (
    <div className="space-y-4">
      {!isDesktopRuntime && <DesktopOnlyBanner featureName="Image Converter" />}

      <div className="grid items-start gap-4 xl:grid-cols-[1fr_1fr]">
        <PageSection
          title="Image Queue"
          description="Add images and inspect EXIF/GPS metadata before exporting."
        >
          <ImageBatchDropZone
            files={files}
            isDragActive={isWindowDragActive}
            disabled={status === "loading"}
            isDesktopRuntime={isDesktopRuntime}
            inspectedPath={inspectedPath}
            acceptedFormats={acceptedFormatsDescription}
            onPick={pickImages}
            onClear={clearQueue}
            onRemove={removeFile}
            onInspectExif={inspectFileExif}
          />
        </PageSection>

        <PageSection
          title="Conversion Settings"
          description="Apply a quick preset or customize format, quality, resize, and EXIF stripping."
        >
          <div className="space-y-3">
            <div>
              <div className="mb-1.5 text-[12px] font-semibold text-(--text-primary)">Quick export presets</div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {IMAGE_EXPORT_PRESETS.map((preset) => {
                  const isActive = activePresetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => applyPreset(preset.id)}
                      disabled={status === "loading"}
                      className={cn(
                        "min-h-11 rounded-lg border px-3 py-2 text-left transition disabled:cursor-not-allowed disabled:opacity-60 lg:min-h-0",
                        isActive
                          ? "border-(--accent) bg-(--accent-surface)"
                          : "bg-(--surface-2) hover:border-(--border-strong) hover:bg-(--surface-hover)",
                      )}
                    >
                      <div className="text-xs font-semibold text-(--text-primary)">{preset.label}</div>
                      <div className="mt-0.5 text-[11px] leading-4 text-(--text-muted)">{preset.description}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-0 flex-1">
                <Input
                  label="Output folder"
                  hint={
                    outputFolderSource === "default"
                      ? "Using the Settings default. Browse to override."
                      : "Converted files are saved here."
                  }
                  placeholder="Choose output folder..."
                  value={outputFolderPath ?? ""}
                  readOnly
                />
              </div>
              <Button
                type="button"
                variant="secondary"
                leadingIcon={FolderOpen}
                onClick={pickOutputFolder}
                disabled={!isDesktopRuntime || status === "loading"}
                className="min-h-11 lg:min-h-0"
              >
                Browse
              </Button>
            </div>

            <Toggle
              label="Privacy Clean Only (Lossless)"
              hint="Keep original format and pixels intact while stripping EXIF, GPS, and XMP container chunks (JPEG, PNG, WebP)."
              checked={stripOnly}
              onCheckedChange={updateStripOnly}
              disabled={status === "loading"}
            />

            <div className="grid gap-3 sm:grid-cols-2">
              <Select
                label="Target format"
                hint={stripOnly ? "Original container format is preserved." : selectedFormat.description}
                options={imageOutputFormatOptions}
                value={outputFormat}
                onChange={(event) => updateOutputFormat(event.target.value as ImageOutputFormat)}
                disabled={stripOnly || status === "loading"}
              />
              <Input
                label={selectedFormat.qualityLabel ?? "Image quality"}
                hint={
                  stripOnly
                    ? "Not used in lossless privacy clean mode."
                    : selectedFormat.usesQuality
                      ? `1-100. Used only for ${selectedFormat.label}.`
                      : `Not used for ${selectedFormat.label}.`
                }
                inputMode="numeric"
                value={qualityInput}
                onChange={(event) => updateQualityInput(event.target.value)}
                onBlur={normalizeQualityInput}
                disabled={stripOnly || !selectedFormat.usesQuality || status === "loading"}
              />
            </div>

            <Toggle
              label="Enable resize"
              hint="Limit width or height while preserving aspect ratio."
              checked={resizeEnabled}
              onCheckedChange={updateResizeEnabled}
              disabled={stripOnly || status === "loading"}
            />

            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                label="Resize width"
                hint="Leave empty to use height only."
                inputMode="numeric"
                placeholder="e.g. 1600"
                value={resizeWidth}
                onChange={(event) => updateResizeWidth(event.target.value)}
                disabled={stripOnly || !resizeEnabled || status === "loading"}
              />
              <Input
                label="Resize height"
                hint="Leave empty to use width only."
                inputMode="numeric"
                placeholder="e.g. 1200"
                value={resizeHeight}
                onChange={(event) => updateResizeHeight(event.target.value)}
                disabled={stripOnly || !resizeEnabled || status === "loading"}
              />
            </div>

            <Toggle
              label="Enable compression"
              hint={selectedFormat.usesCompression ? "Use stronger lossless compression." : `Not used for ${selectedFormat.label}.`}
              checked={!stripOnly && selectedFormat.usesCompression && compress}
              onCheckedChange={updateCompress}
              disabled={stripOnly || !selectedFormat.usesCompression || status === "loading"}
            />

            <Toggle
              label="Strip EXIF & GPS metadata"
              hint="Omit camera, timestamp, and location metadata from exported images."
              checked={stripOnly || stripMetadata}
              onCheckedChange={updateStripMetadata}
              disabled={stripOnly || status === "loading"}
            />

            <div className="text-[11px] leading-4 text-(--text-muted)">{outputModeDescription}</div>

            <div className="flex flex-wrap gap-2">
              <Button
                leadingIcon={stripOnly ? ShieldCheck : ArrowRightLeft}
                onClick={runConversion}
                loading={status === "loading"}
                disabled={!isDesktopRuntime}
                className="min-h-11 lg:min-h-0"
              >
                {stripOnly ? "Strip Metadata Losslessly" : "Run conversion"}
              </Button>
            </div>
          </div>
        </PageSection>
      </div>

      <PageSection
        title="EXIF & Privacy Inspector"
        description="Inspect camera, capture, software, and GPS metadata embedded in a queued image."
        actions={
          inspectedPath ? (
            <Button
              variant="ghost"
              size="sm"
              leadingIcon={X}
              onClick={clearExifInspector}
              className="min-h-11 lg:min-h-0"
            >
              Close
            </Button>
          ) : null
        }
      >
        {!inspectedPath ? (
          <EmptyState
            icon={ShieldCheck}
            title="No image inspected yet"
            description="Click Inspect EXIF on any queued image to inspect embedded tags and GPS coordinates."
          />
        ) : exifStatus === "loading" ? (
          <div className="space-y-2 rounded-lg border bg-(--surface-2) p-3" aria-busy="true">
            <div className="h-4 w-48 animate-pulse rounded bg-(--surface-3)" />
            <div className="h-3 w-full animate-pulse rounded bg-(--surface-3)" />
            <div className="h-3 w-5/6 animate-pulse rounded bg-(--surface-3)" />
          </div>
        ) : exifStatus === "error" && exifError ? (
          <ErrorBanner title="EXIF inspection failed" message={exifError} icon={AlertTriangle} />
        ) : exifReport ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-(--surface-2) px-3 py-2.5">
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-(--text-primary)">
                  {getBaseName(exifReport.path)}
                </div>
                <div className="truncate font-mono text-[11px] text-(--text-muted)">
                  {truncateMiddle(exifReport.path, 42, 20)}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {exifReport.hasGps ? (
                  <span
                    style={{
                      backgroundColor: "var(--status-danger-bg)",
                      borderColor: "var(--status-danger-border)",
                      color: "var(--status-danger-text)",
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold"
                  >
                    <ShieldAlert className="size-3.5" />
                    GPS Detected
                  </span>
                ) : (
                  <span
                    style={{
                      backgroundColor: "var(--status-ok-bg)",
                      borderColor: "var(--status-ok-border)",
                      color: "var(--status-ok-text)",
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold"
                  >
                    <ShieldCheck className="size-3.5" />
                    No GPS Data
                  </span>
                )}
                <span className="rounded-full border border-(--border-subtle) bg-(--surface-3) px-2.5 py-0.5 font-mono text-xs text-(--text-secondary)">
                  {exifReport.summaryCount} tags
                </span>
              </div>
            </div>

            {exifReport.hasNonDefaultOrientation ? (
              <div
                className="flex items-start gap-2.5 rounded-lg border px-3 py-2.5 text-xs leading-5"
                style={{
                  backgroundColor: "var(--status-warn-bg)",
                  borderColor: "var(--status-warn-border)",
                  color: "var(--status-warn-text)",
                }}
              >
                <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                <div>
                  <span className="font-semibold">Rotated orientation tag detected: </span>
                  Privacy Clean Only removes the EXIF Orientation tag without re-encoding pixels, so rotated camera photos may appear sideways unless converted normally.
                </div>
              </div>
            ) : null}

            {exifReport.fields.length === 0 ? (
              <EmptyState
                icon={ShieldCheck}
                title="No EXIF metadata found"
                description={exifReport.note ?? "This image contains no readable EXIF or GPS metadata."}
              />
            ) : (
              <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
                {exifReport.fields.map((field, index) => (
                  <div
                    key={`${field.tag}-${index}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-(--surface-2) px-3 py-2 text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <span className="rounded border border-(--border-subtle) bg-(--surface-3) px-1.5 py-0.5 text-[10px] font-semibold uppercase text-(--text-muted)">
                        {field.category}
                      </span>
                      <span className="font-semibold text-(--text-primary)">{field.tag}</span>
                    </div>
                    <span className="break-all font-mono text-(--text-secondary)">{field.value}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : null}
      </PageSection>

      <PageSection
        title="Progress"
        description="Conversion progress and batch summary."
      >
        <div className="space-y-3">
          <ProgressBar
            label={currentFileName ? `${progressStatus} - ${currentFileName}` : progressStatus}
            value={progressPercent}
            tone={status === "error" ? "amber" : "teal"}
          />

          {errorMessage ? (
            <ErrorBanner title="Conversion needs review" message={errorMessage} />
          ) : null}

          {response ? (
            <ResultCard
              title="Batch Summary"
              description="Summary of the last conversion run."
              rows={summaryRows}
            />
          ) : (
            <EmptyState
              icon={Gauge}
              title="No batch has been run yet"
              description="Run conversion or lossless privacy clean to see progress and results."
            />
          )}
        </div>
      </PageSection>

      <PageSection
        title="Per-file Results"
        description="Review per-file status and output paths."
      >
        <ImageConversionResultList
          results={response?.results ?? []}
          onCopyOutputPath={copyOutputPath}
        />
      </PageSection>
    </div>
  );
}
