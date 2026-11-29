import {
  ClipboardCopy,
  FileText,
  FolderOpen,
  Gauge,
  Layers,
} from "lucide-react";
import { useState } from "react";
import { useOutletContext } from "react-router-dom";
import { useShell } from "@/app/providers/ShellProvider";
import { DesktopOnlyBanner } from "@/components/common/DesktopOnlyBanner";
import { EmptyState } from "@/components/common/EmptyState";
import { ErrorBanner } from "@/components/common/ErrorBanner";
import { PageSection } from "@/components/common/PageSection";
import { ResultCard } from "@/components/common/ResultCard";
import { Button } from "@/components/ui/Button";
import { CompactTabs, type CompactTabItem } from "@/components/ui/CompactTabs";
import { Input } from "@/components/ui/Input";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { Select } from "@/components/ui/Select";
import type { AppBootstrapState } from "@/types/app";
import { PdfMetadataPanel } from "./PdfMetadataPanel";
import { PdfQueueDropZone } from "./PdfQueueDropZone";
import { PdfResultFileList } from "./PdfResultFileList";
import type { PdfSplitMode, PdfToolOperation } from "./pdf-tools.types";
import {
  buildResultRows,
  getAcceptedExtensions,
  getQueueDescription,
  pdfOperationOptions,
} from "./pdf-tools.utils";
import { usePdfTools } from "./usePdfTools";

type PdfWorkspaceMode = "operations" | "metadata";

const pdfWorkspaceModes = [
  {
    id: "operations",
    label: "PDF Operations",
    icon: Layers,
  },
  {
    id: "metadata",
    label: "Metadata Editor",
    icon: FileText,
  },
] satisfies CompactTabItem<PdfWorkspaceMode>[];

export function PdfToolsWorkspace() {
  const bootstrap = useOutletContext<AppBootstrapState>();
  const { defaultOutputFolder } = useShell();
  const [workspaceMode, setWorkspaceMode] = useState<PdfWorkspaceMode>("operations");
  const {
    operation,
    splitMode,
    splitPageRange,
    splitRangeError,
    splitSelectedCount,
    files,
    outputFolderPath,
    outputFolderSource,
    outputFileName,
    outputPathPreview,
    status,
    progressPercent,
    progressStatus,
    currentItemName,
    isWindowDragActive,
    result,
    errorMessage,
    isDesktopRuntime,
    pickFiles,
    pickOutputFolder,
    setOperation,
    setSplitMode,
    setSplitPageRange,
    removeFile,
    moveFileUp,
    moveFileDown,
    clearQueue,
    setOutputFileName,
    normalizeOutputFile,
    copyPath,
    copyResultSummary,
    runOperation,
  } = usePdfTools(bootstrap, defaultOutputFolder);

  const resultRows = buildResultRows(result);

  return (
    <div className="space-y-4">
      {!isDesktopRuntime && <DesktopOnlyBanner featureName="PDF Tools" />}

      <CompactTabs items={pdfWorkspaceModes} value={workspaceMode} onChange={setWorkspaceMode} />

      {workspaceMode === "metadata" ? (
        <PdfMetadataPanel />
      ) : (
        <>
          <div className="grid items-start gap-4 xl:grid-cols-[1fr_1fr]">
            <PageSection title="Document Queue" description={getQueueDescription(operation)}>
              <PdfQueueDropZone
                operation={operation}
                files={files}
                isDragActive={isWindowDragActive}
                disabled={status === "loading"}
                onPick={pickFiles}
                onClear={clearQueue}
                onRemove={removeFile}
                onMoveUp={moveFileUp}
                onMoveDown={moveFileDown}
              />
            </PageSection>

            <PageSection
              title="Operation Settings"
              description="Choose the operation, output folder, and filename."
            >
              <div className="space-y-3">
                <Select
                  label="PDF operation"
                  hint="Merge/image-to-PDF create one file; split/PDF-to-image create a set."
                  options={pdfOperationOptions}
                  value={operation}
                  onChange={(event) => setOperation(event.target.value as PdfToolOperation)}
                />

                {operation === "split" ? (
                  <div className="space-y-3 rounded-xl border border-(--border-subtle) bg-(--surface-inset) p-3">
                    <div className="space-y-1.5">
                      <span className="block text-[12px] font-semibold text-(--text-primary)">Split mode</span>
                      <div className="grid gap-2 sm:grid-cols-2" role="group" aria-label="Split mode">
                        {(
                          [
                            { id: "per-page", label: "Split every page" },
                            { id: "extract-range", label: "Extract page range" },
                          ] satisfies { id: PdfSplitMode; label: string }[]
                        ).map((option) => (
                          <button
                            key={option.id}
                            type="button"
                            aria-pressed={splitMode === option.id}
                            disabled={status === "loading"}
                            onClick={() => setSplitMode(option.id)}
                            className={`min-h-11 cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--accent) disabled:cursor-not-allowed disabled:opacity-60 lg:min-h-0 ${
                              splitMode === option.id
                                ? "border-(--accent) bg-(--accent) text-(--on-accent)"
                                : "border-(--border-subtle) bg-(--surface-2) text-(--text-secondary) hover:border-(--border-strong) hover:bg-(--surface-hover) hover:text-(--text-primary)"
                            }`}
                          >
                            {option.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <Input
                      label={splitMode === "extract-range" ? "Page range (required)" : "Page range (optional)"}
                      hint={
                        splitMode === "extract-range"
                          ? "Produces one merged PDF from the specified pages, e.g. 1-5, 8, 12-15."
                          : "Leave blank to split all pages, or specify pages like 1-5, 8."
                      }
                      placeholder="1-5, 8, 12-15"
                      value={splitPageRange}
                      error={splitRangeError}
                      onChange={(event) => setSplitPageRange(event.target.value)}
                    />
                    {!splitRangeError && splitSelectedCount > 0 ? (
                      <p className="font-mono text-[11px] tabular-nums text-(--text-muted)">
                        {splitSelectedCount} {splitSelectedCount === 1 ? "page" : "pages"} selected
                      </p>
                    ) : null}
                  </div>
                ) : null}

                <div className="flex flex-wrap items-end gap-2">
                  <div className="min-w-0 flex-1">
                    <Input
                      label="Output folder"
                      hint={
                        outputFolderSource === "default"
                          ? "Using the Settings default. Browse to override this run."
                          : "Used for this operation's results."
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
                  >
                    Browse
                  </Button>
                </div>

                {operation === "merge" || operation === "image-to-pdf" ? (
                  <Input
                    label="Output filename"
                    hint="The filename will be cleaned of invalid characters and must end with .pdf."
                    placeholder="Example: merged.pdf"
                    value={outputFileName}
                    onChange={(event) => setOutputFileName(event.target.value)}
                    onBlur={normalizeOutputFile}
                  />
                ) : null}

                <Input
                  label="Output preview"
                  hint="Result location based on the folder and filename you selected."
                  value={outputPathPreview}
                  readOnly
                />

                <div className="rounded-xl border bg-(--surface-inset) p-3 text-sm leading-5 text-(--text-secondary)">
                  Accepted:{" "}
                  <span className="font-mono text-(--text-primary)">
                    {getAcceptedExtensions(operation).join(", ").toUpperCase()}
                  </span>
                </div>

                <div className="flex flex-wrap gap-3">
                  <Button
                    leadingIcon={Layers}
                    onClick={runOperation}
                    loading={status === "loading"}
                    disabled={!isDesktopRuntime}
                  >
                    Run PDF operation
                  </Button>
                </div>
              </div>
            </PageSection>
          </div>

          <PageSection title="Progress & Summary" description="Track processing and the latest result.">
            <div className="space-y-3">
              <ProgressBar
                label={currentItemName ? `${progressStatus} - ${currentItemName}` : progressStatus}
                value={progressPercent}
                tone={status === "error" ? "amber" : "cyan"}
              />

              {errorMessage ? <ErrorBanner title="PDF operation failed" message={errorMessage} /> : null}

              {resultRows.length > 0 ? (
                <ResultCard
                  title="Operation Summary"
                  description="Latest result for the active PDF operation."
                  rows={resultRows}
                  footer={
                    <Button variant="outline" leadingIcon={ClipboardCopy} onClick={copyResultSummary}>
                      Copy summary
                    </Button>
                  }
                />
              ) : (
                <EmptyState
                  icon={Gauge}
                  title="No operation results yet"
                  description="Run a PDF operation to see progress and results."
                />
              )}
            </div>
          </PageSection>

          <PageSection
            title="File Output"
            description="Generated files and copy-ready output paths."
          >
            <PdfResultFileList result={result} onCopyPath={copyPath} />
          </PageSection>
        </>
      )}
    </div>
  );
}
