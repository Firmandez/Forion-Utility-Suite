import {
  AlertTriangle,
  ContactRound,
  Download,
  ImagePlus,
  Link2,
  Mail,
  MessageCircleMore,
  QrCode,
  RotateCcw,
  Trash2,
  Wifi,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { EmptyState } from "@/components/common/EmptyState";
import { PageSection } from "@/components/common/PageSection";
import { Button } from "@/components/ui/Button";
import { CompactTabs, type CompactTabItem } from "@/components/ui/CompactTabs";
import { FileDropZone } from "@/components/ui/FileDropZone";
import { Select } from "@/components/ui/Select";
import { notify } from "@/components/ui/Toast";
import { cn, formatFileSize } from "@/lib/utils";
import type { AppBootstrapState } from "@/types/app";
import { DynamicPresetFields } from "./QRGeneratorFields";
import { ColorSwatchCard, RangeField, ScanProtectionTooltip, ValidationPanel } from "./QRGeneratorPrimitives";
import type { QRFormState, QRPresetId } from "./qr-generator.types";
import { useQrCodeStyling } from "./useQrCodeStyling";
import {
  buildInitialQrFormState,
  buildQrPayload,
  clamp,
  DEFAULT_LOGO_SIZE_PERCENT,
  MAX_LOGO_SIZE_PERCENT,
  MAX_QR_SIZE,
  MIN_LOGO_SIZE_PERCENT,
  MIN_QR_SIZE,
  PREVIEW_PLACEHOLDER_DATA,
  qrErrorCorrectionOptions,
  qrPresetDefinitions,
} from "./qr-generator.utils";

const logoAccept = {
  "image/*": [".png", ".jpg", ".jpeg", ".svg", ".webp"],
};

const presetIconMap = {
  text: QrCode,
  url: Link2,
  wifi: Wifi,
  whatsapp: MessageCircleMore,
  email: Mail,
  vcard: ContactRound,
} satisfies Record<QRPresetId, typeof QrCode>;

const qrPresetTabs = qrPresetDefinitions.map((preset) => ({
  id: preset.id,
  label: preset.label,
  icon: presetIconMap[preset.id],
})) satisfies CompactTabItem<QRPresetId>[];

export function QRGeneratorWorkspace() {
  useOutletContext<AppBootstrapState>();
  const [form, setForm] = useState<QRFormState>(() => buildInitialQrFormState());
  const [logoFiles, setLogoFiles] = useState<File[]>([]);
  const [logoPreviewUrl, setLogoPreviewUrl] = useState<string | null>(null);

  const hasLogo = logoFiles.length > 0 && Boolean(logoPreviewUrl);
  const qrBuild = buildQrPayload(form, hasLogo);
  const previewPayload = qrBuild.errors.length === 0 ? qrBuild.data : PREVIEW_PLACEHOLDER_DATA;

  const { containerRef, exportQr } = useQrCodeStyling({
    data: previewPayload,
    foregroundColor: form.foregroundColor,
    backgroundColor: form.backgroundColor,
    size: form.size,
    effectiveCorrectionLevel: qrBuild.effectiveCorrectionLevel,
    logoUrl: logoPreviewUrl,
    logoSizePercent: form.logoSizePercent,
  });

  const activePreset = qrPresetDefinitions.find((preset) => preset.id === form.preset) ?? qrPresetDefinitions[0];
  const canExport = qrBuild.errors.length === 0 && qrBuild.data.length > 0;

  useEffect(() => {
    return () => {
      if (logoPreviewUrl) {
        URL.revokeObjectURL(logoPreviewUrl);
      }
    };
  }, [logoPreviewUrl]);

  const updateForm = <Key extends keyof QRFormState>(key: Key, value: QRFormState[Key]) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const handlePresetChange = (preset: QRPresetId) => {
    setForm((current) => ({ ...current, preset }));
  };

  const clearLogo = (withToast = true) => {
    if (logoPreviewUrl) {
      URL.revokeObjectURL(logoPreviewUrl);
    }

    setLogoFiles([]);
    setLogoPreviewUrl(null);
    setForm((current) => ({
      ...current,
      logoSizePercent: DEFAULT_LOGO_SIZE_PERCENT,
    }));

    if (withToast) {
      notify.info("Logo removed", "QR now uses the full pattern without a center logo.");
    }
  };

  const handleLogoFilesChange = (files: File[]) => {
    const nextFile = files[0];

    if (!nextFile) {
      clearLogo(false);
      return;
    }

    if (!nextFile.type.startsWith("image/")) {
      notify.error("Invalid logo", "Choose a PNG, JPG, SVG, or WEBP image file.");
      return;
    }

    if (nextFile.size > 2_500_000) {
      notify.error("Logo too large", "Use a logo under 2.5 MB for smooth preview and export.");
      return;
    }

    if (logoPreviewUrl) {
      URL.revokeObjectURL(logoPreviewUrl);
    }

    const nextUrl = URL.createObjectURL(nextFile);
    setLogoFiles([nextFile]);
    setLogoPreviewUrl(nextUrl);
    setForm((current) => ({
      ...current,
      logoSizePercent: clamp(current.logoSizePercent, MIN_LOGO_SIZE_PERCENT, MAX_LOGO_SIZE_PERCENT),
    }));
    notify.success("Logo applied", "Logo placed in QR center with scan-safe protection enabled.");
  };

  const handleExport = async (extension: "png" | "svg") => {
    if (!canExport) {
      notify.error("QR not ready", "Fix validation errors before exporting.");
      return;
    }

    try {
      const outputPath = await exportQr(extension, qrBuild.fileStem);

      if (!outputPath) {
        return;
      }

      notify.success(
        `QR ${extension.toUpperCase()} exported`,
        `QR ${activePreset.label} saved to ${outputPath}.`,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : "Export could not be processed.";
      notify.error("Export failed", message);
    }
  };

  const handleReset = () => {
    clearLogo(false);
    setForm(buildInitialQrFormState());
    notify.info("QR Generator reset", "QR type, content, colors, size, and logo have been reset.");
  };

  return (
    <div className="grid items-start gap-4 min-[1120px]:grid-cols-[minmax(0,1.12fr)_minmax(340px,0.88fr)]">
      <div className="space-y-4">
        <PageSection
          title="QR Content"
          description="Choose a QR type and fill the required fields."
        >
          <div className="space-y-3">
            <CompactTabs items={qrPresetTabs} value={form.preset} onChange={handlePresetChange} />
            <DynamicPresetFields form={form} updateForm={updateForm} />
            <ValidationPanel errors={qrBuild.errors} warnings={qrBuild.warnings} />
          </div>
        </PageSection>

        <PageSection
          title="Style & Export"
          description="Tune colors, size, scan protection, and logo."
          actions={
            <span className="font-mono text-xs text-(--text-muted)">
              PNG / SVG
            </span>
          }
        >
          <div className="space-y-3">
            <div className="grid gap-3 lg:grid-cols-2">
              <ColorSwatchCard
                label="Foreground color"
                hint="Color for QR modules, finder patterns, and corner markers."
                value={form.foregroundColor}
                onChange={(value) => updateForm("foregroundColor", value)}
              />
              <ColorSwatchCard
                label="Background color"
                hint="Base canvas color. High contrast makes scanning more reliable."
                value={form.backgroundColor}
                onChange={(value) => updateForm("backgroundColor", value)}
              />
            </div>

            <div className="grid gap-3 xl:grid-cols-[1fr_1fr_0.9fr]">
              <RangeField
                label="QR size"
                hint="Export resolution matches this value."
                min={MIN_QR_SIZE}
                max={MAX_QR_SIZE}
                step={4}
                value={form.size}
                suffix="px"
                onChange={(value) => updateForm("size", value)}
              />
              <RangeField
                label="Logo size"
                hint={hasLogo ? "Clamped to a safe range so the logo doesn't cover important modules." : "Upload a logo first to adjust its scale."}
                min={MIN_LOGO_SIZE_PERCENT}
                max={MAX_LOGO_SIZE_PERCENT}
                step={1}
                value={form.logoSizePercent}
                suffix="%"
                disabled={!hasLogo}
                onChange={(value) => updateForm("logoSizePercent", value)}
              />
              <div className="space-y-1">
                <div>
                  <div className="flex items-center gap-1.5 text-[12px] font-semibold text-(--text-primary)">
                    <span>Scan protection</span>
                    <ScanProtectionTooltip />
                  </div>
                  <div className="mt-0.5 text-[11px] leading-4 text-(--text-muted)">
                    When a logo is active, export automatically uses at least level H.
                  </div>
                </div>
                <Select
                  aria-label="Scan protection"
                  options={qrErrorCorrectionOptions}
                  value={form.errorCorrectionLevel}
                  onChange={(event) => updateForm("errorCorrectionLevel", event.target.value as QRFormState["errorCorrectionLevel"])}
                />
              </div>
            </div>

            <div className="grid gap-3 xl:grid-cols-[1.12fr_0.88fr]">
              <FileDropZone
                label="Center logo"
                hint="Use a simple, high-contrast logo. Formats: PNG, JPG, SVG, or WEBP."
                files={logoFiles}
                onFilesChange={handleLogoFilesChange}
                accept={logoAccept}
                multiple={false}
              />

              <div className="surface-panel-alt flex flex-col gap-3 p-3">
                <div>
                  <div className="text-sm font-semibold text-(--text-primary)">Preview logo</div>
                  <div className="mt-0.5 text-xs leading-4 text-(--text-muted)">Use a simple logo with clear padding.</div>
                </div>

                {logoPreviewUrl && logoFiles[0] ? (
                  <div className="space-y-3">
                    <div className="flex items-center gap-3 rounded-lg border bg-(--surface-inset) p-2.5">
                      <div className="flex size-10 items-center justify-center overflow-hidden rounded-lg border bg-white">
                        <img src={logoPreviewUrl} alt={logoFiles[0].name} className="max-h-full max-w-full object-contain" />
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-(--text-primary)">{logoFiles[0].name}</div>
                        <div className="mt-1 text-xs text-(--text-muted)">{formatFileSize(logoFiles[0].size)}</div>
                        <div className="mt-1 text-xs text-(--accent-strong)">Rendered at {form.logoSizePercent}%</div>
                      </div>
                    </div>
                    <Button variant="outline" leadingIcon={Trash2} onClick={() => clearLogo()}>
                       Remove logo
                    </Button>
                  </div>
                ) : (
                  <EmptyState
                    icon={ImagePlus}
                    title="No logo added"
                    description="Upload a logo to create a branded QR. The system will adjust error correction to keep it scannable."
                  />
                )}
              </div>
            </div>

            <div className="flex flex-wrap gap-3">
              <Button onClick={() => void handleExport("png")} leadingIcon={Download}>
                Export PNG
              </Button>
              <Button variant="secondary" onClick={() => void handleExport("svg")} leadingIcon={Download}>
                Export SVG
              </Button>
              <Button variant="outline" onClick={handleReset} leadingIcon={RotateCcw}>
                Reset
              </Button>
            </div>
          </div>
        </PageSection>
      </div>

      <div className="space-y-4 min-[1120px]:sticky min-[1120px]:top-4">
        <PageSection
          title="QR Preview"
          description="Live code preview and export readiness."
        >
          <div className="space-y-3">
            <div className="surface-panel-alt relative overflow-hidden p-3">
              <div className="flex items-center justify-between gap-3">
                <div className="text-xs font-medium text-(--text-muted)">Realtime canvas</div>
                <span className="font-mono text-xs tabular-nums text-(--text-muted)">
                  {form.size}px
                </span>
              </div>
              <div className="mt-3 flex justify-center">
                <div
                  className={cn(
                    "relative flex min-h-[260px] w-full items-center justify-center rounded-xl border border-(--border-strong) bg-(--surface-2) p-3",
                    qrBuild.errors.length > 0 && "opacity-65",
                  )}
                >
                  <div
                    ref={containerRef}
                    className="flex w-full items-center justify-center [&>svg]:h-auto [&>svg]:max-w-full"
                  />
                  {qrBuild.errors.length > 0 ? (
                    <div className="absolute inset-0 flex items-center justify-center bg-black/55 p-3">
                      <div className="max-w-xs rounded-xl border border-(--border-strong) bg-(--surface-1) p-3 text-center shadow-lg">
                        <div
                          className="mx-auto flex size-9 items-center justify-center rounded-lg border"
                          style={{
                            backgroundColor: "var(--status-warn-bg)",
                            borderColor: "var(--status-warn-border)",
                            color: "var(--status-warn-text)",
                          }}
                        >
                          <AlertTriangle className="size-4" />
                        </div>
                        <div className="mt-2 text-sm font-semibold text-(--text-primary)">Waiting for valid input</div>
                        <p className="mt-1 text-xs leading-4 text-(--text-secondary)">Fix the highlighted fields to preview and export.</p>
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
          </div>
        </PageSection>
      </div>
    </div>
  );
}
