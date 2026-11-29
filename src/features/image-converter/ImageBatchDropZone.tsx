import { Eye, FolderPlus, ImageUp, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { cn, truncateMiddle } from "@/lib/utils";
import type { ImageQueueItem } from "./image-converter.types";

interface ImageBatchDropZoneProps {
  files: ImageQueueItem[];
  isDragActive: boolean;
  disabled?: boolean;
  isDesktopRuntime?: boolean;
  inspectedPath?: string;
  acceptedFormats: string;
  onPick: () => void;
  onClear: () => void;
  onRemove: (path: string) => void;
  onInspectExif?: (path: string) => void;
}

export function ImageBatchDropZone({
  files,
  isDragActive,
  disabled = false,
  isDesktopRuntime = false,
  inspectedPath,
  acceptedFormats,
  onPick,
  onClear,
  onRemove,
  onInspectExif,
}: ImageBatchDropZoneProps) {
  return (
    <div className="space-y-2.5">
      <div
        className={cn(
          "rounded-lg border border-dashed bg-(--surface-2) p-3 transition",
          isDragActive ? "border-(--primary) bg-(--accent-surface)" : "hover:border-(--border-strong) hover:bg-(--surface-hover)",
          disabled && "pointer-events-none opacity-70",
        )}
      >
        <div className="mx-auto flex max-w-2xl flex-col items-center gap-2.5 text-center">
          <div
            className="flex size-9 items-center justify-center rounded-lg border"
            style={{
              backgroundColor: "var(--status-ok-bg)",
              borderColor: "var(--status-ok-border)",
              color: "var(--status-ok-text)",
            }}
          >
            <ImageUp className="size-4" />
          </div>
          <div>
            <div className="text-sm font-semibold text-(--text-primary)">
              {isDragActive ? "Drop images to add them" : "Drop multiple images into this area"}
            </div>
            <div className="mt-1 max-w-xl text-xs leading-4 text-(--text-secondary)">{acceptedFormats}.</div>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <Button variant="outline" leadingIcon={FolderPlus} onClick={onPick} disabled={disabled} className="min-h-11 lg:min-h-0">
              Choose images
            </Button>
            <Button variant="ghost" leadingIcon={Trash2} onClick={onClear} disabled={disabled || files.length === 0} className="min-h-11 lg:min-h-0">
              Clear queue
            </Button>
          </div>
        </div>
      </div>

      {files.length > 0 ? (
        <div className="space-y-1.5">
          {files.map((file) => {
            const isInspected = inspectedPath === file.path;
            return (
              <div
                key={file.path}
                className={cn(
                  "flex items-start justify-between gap-3 rounded-lg border bg-(--surface-2) px-3 py-2.5 transition",
                  isInspected && "border-(--accent)",
                )}
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-(--text-primary)">{truncateMiddle(file.fileName, 26, 14)}</div>
                  <div className="mt-1 break-all font-mono text-[12px] leading-5 text-(--text-muted)">
                    {truncateMiddle(file.path, 36, 18)}
                  </div>
                  <div
                    className="mt-1.5 inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-medium uppercase tracking-wider"
                    style={{
                      backgroundColor: "var(--status-ok-bg)",
                      borderColor: "var(--status-ok-border)",
                      color: "var(--status-ok-text)",
                    }}
                  >
                    {file.extension.toUpperCase()}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  {onInspectExif ? (
                    <button
                      type="button"
                      aria-label={`Inspect EXIF for ${file.fileName}`}
                      onClick={() => onInspectExif(file.path)}
                      disabled={disabled || !isDesktopRuntime}
                      className={cn(
                        "inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-60 lg:min-h-0",
                        isInspected
                          ? "border-(--accent) bg-(--accent-surface) text-(--accent-text)"
                          : "bg-(--surface-inset) text-(--text-secondary) hover:border-(--border-strong) hover:text-(--text-primary)",
                      )}
                    >
                      <Eye className="size-3.5" />
                      Inspect EXIF
                    </button>
                  ) : null}

                  <button
                    type="button"
                    aria-label={`Remove ${file.fileName}`}
                    onClick={() => onRemove(file.path)}
                    disabled={disabled}
                    className="inline-flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center rounded-lg border bg-(--surface-inset) text-(--text-secondary) transition hover:border-(--border-strong) hover:text-(--text-primary) disabled:cursor-not-allowed disabled:opacity-60 lg:min-h-0 lg:min-w-0 lg:size-8"
                  >
                    <X className="size-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
