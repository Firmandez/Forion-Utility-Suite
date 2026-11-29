import {
  CheckCircle2,
  ClipboardCopy,
  Clock,
  FolderSearch2,
  Gauge,
  GitCompareArrows,
  RotateCcw,
  ShieldCheck,
  ShieldX,
} from "lucide-react";
import { useOutletContext } from "react-router-dom";
import { DesktopOnlyBanner } from "@/components/common/DesktopOnlyBanner";
import { EmptyState } from "@/components/common/EmptyState";
import { ErrorBanner } from "@/components/common/ErrorBanner";
import { PageSection } from "@/components/common/PageSection";
import { ResultCard } from "@/components/common/ResultCard";
import { Button } from "@/components/ui/Button";
import { CompactTabs, type CompactTabItem } from "@/components/ui/CompactTabs";
import { Input } from "@/components/ui/Input";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { cn, truncateMiddle } from "@/lib/utils";
import type { AppBootstrapState, HashResultResponse } from "@/types/app";
import type { HashAlgorithm, HashCheckerMode } from "./hash-checker.types";
import { HashDigestCard } from "./HashDigestCard";
import { HashFileDropZone } from "./HashFileDropZone";
import { useHashChecker } from "./useHashChecker";
import { compareFileHashes, compareReferenceHash } from "./hash-checker.utils";

const HASH_MODE_TABS: CompactTabItem<HashCheckerMode>[] = [
  { id: "verify", label: "Verify Single File", icon: ShieldCheck },
  { id: "compare", label: "Compare 2 Files", icon: GitCompareArrows },
];

const COMPARE_ALGORITHMS: ReadonlyArray<{ key: HashAlgorithm; label: string }> = [
  { key: "md5", label: "MD5" },
  { key: "sha1", label: "SHA-1" },
  { key: "sha256", label: "SHA-256" },
];

export function HashCheckerWorkspace() {
  const bootstrap = useOutletContext<AppBootstrapState>();
  const {
    mode,
    selectedFileName,
    selectedFilePath,
    referenceHash,
    result,
    status,
    progressPercent,
    progressStatus,
    isWindowDragActive,
    errorMessage,
    fileB,
    isDesktopRuntime,
    setMode,
    pickFile,
    pickFileB,
    clearSelection,
    clearSelectionB,
    setReferenceHash,
    runHash,
    runHashB,
    runCompareBoth,
    resetCompare,
    copyHashValue,
  } = useHashChecker(bootstrap);

  const compareState = compareReferenceHash(referenceHash, result);
  const dualComparison = compareFileHashes(result, fileB.result);
  const isCompareBusy = status === "loading" || fileB.status === "loading";

  return (
    <div className="space-y-4">
      {!isDesktopRuntime && <DesktopOnlyBanner featureName="Hash Checker" />}

      <CompactTabs items={HASH_MODE_TABS} value={mode} onChange={setMode} />

      {mode === "verify" ? (
        <>
          <div className="grid items-start gap-4 xl:grid-cols-[1.05fr_0.95fr]">
            <PageSection
              title="Source File"
              description="Choose a file and generate MD5, SHA1, and SHA256 hashes."
            >
              <div className="space-y-3">
                <HashFileDropZone
                  selectedFilePath={selectedFilePath}
                  selectedFileName={selectedFileName}
                  isDragActive={isWindowDragActive}
                  disabled={status === "loading"}
                  onPick={pickFile}
                  onClear={clearSelection}
                />

                <Input
                  label="Reference hash"
                  hint="Paste a reference hash to compare against generated digests."
                  placeholder="Enter an MD5, SHA1, or SHA256 hash..."
                  value={referenceHash}
                  onChange={(event) => setReferenceHash(event.target.value)}
                />

                <div className="flex flex-wrap gap-2">
                  <Button
                    leadingIcon={ShieldCheck}
                    onClick={runHash}
                    loading={status === "loading"}
                    disabled={!selectedFilePath || !isDesktopRuntime}
                    className="min-h-11 lg:min-h-0"
                  >
                    Generate hashes
                  </Button>
                  <Button
                    variant="outline"
                    leadingIcon={FolderSearch2}
                    onClick={pickFile}
                    disabled={status === "loading" || !isDesktopRuntime}
                    className="min-h-11 lg:min-h-0"
                  >
                    Choose another file
                  </Button>
                </div>
              </div>
            </PageSection>

            <PageSection
              title="Progress & File Info"
              description="Progress and selected file summary."
            >
              <div className="space-y-3">
                <ProgressBar
                  label={progressStatus}
                  value={progressPercent}
                  tone={status === "error" ? "amber" : "cyan"}
                />

                {errorMessage ? (
                  <ErrorBanner title="Hash generation failed" message={errorMessage} icon={ShieldX} />
                ) : null}

                {result ? (
                  <ResultCard
                    title="File Summary"
                    rows={[
                      { label: "File name", value: result.fileName },
                      { label: "File size", value: `${result.fileSize.toLocaleString("en-US")} bytes`, mono: true },
                      { label: "Selected path", value: selectedFilePath ? truncateMiddle(selectedFilePath, 24, 16) : "Unavailable" },
                      { label: "Reference", value: compareState.status === "match" ? "Match" : compareState.status === "not-match" ? "No match" : "Waiting" },
                    ]}
                  />
                ) : (
                  <EmptyState
                    icon={Gauge}
                    title="No hash results yet"
                    description="Choose a file and generate hashes to see results."
                  />
                )}
              </div>
            </PageSection>
          </div>

          <PageSection
            title="Generated Digests"
            description="Copy individual digests and compare against the reference."
          >
            <div className="grid gap-3 xl:grid-cols-3">
              <HashDigestCard
                label="MD5"
                value={result?.md5}
                compareStatus={compareState.status === "idle" ? "idle" : compareState.matches.md5 ? "match" : "not-match"}
                onCopy={() => copyHashValue("MD5", result?.md5)}
              />
              <HashDigestCard
                label="SHA1"
                value={result?.sha1}
                compareStatus={compareState.status === "idle" ? "idle" : compareState.matches.sha1 ? "match" : "not-match"}
                onCopy={() => copyHashValue("SHA1", result?.sha1)}
              />
              <HashDigestCard
                label="SHA256"
                value={result?.sha256}
                compareStatus={compareState.status === "idle" ? "idle" : compareState.matches.sha256 ? "match" : "not-match"}
                onCopy={() => copyHashValue("SHA256", result?.sha256)}
              />
            </div>
          </PageSection>
        </>
      ) : (
        <div className="space-y-4">
          <div className="surface-panel flex flex-wrap items-center justify-between gap-3 p-3">
            <div className="text-xs text-(--text-secondary)">
              Select or drop two files to compare their MD5, SHA-1, and SHA-256 digests side by side.
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                leadingIcon={GitCompareArrows}
                onClick={runCompareBoth}
                loading={isCompareBusy}
                disabled={!selectedFilePath || !fileB.selectedFilePath || !isDesktopRuntime || isCompareBusy}
                className="min-h-11 lg:min-h-0"
              >
                Compare Both Files
              </Button>
              <Button
                variant="outline"
                leadingIcon={RotateCcw}
                onClick={resetCompare}
                disabled={isCompareBusy || (!selectedFilePath && !fileB.selectedFilePath)}
                className="min-h-11 lg:min-h-0"
              >
                Reset
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {(
              [
                {
                  slotLabel: "File A",
                  selectedPath: selectedFilePath,
                  selectedName: selectedFileName,
                  slotStatus: status,
                  slotProgress: progressPercent,
                  slotProgressLabel: progressStatus,
                  slotError: errorMessage,
                  slotResult: result,
                  onPick: pickFile,
                  onClear: clearSelection,
                  onRun: runHash,
                },
                {
                  slotLabel: "File B",
                  selectedPath: fileB.selectedFilePath,
                  selectedName: fileB.selectedFileName,
                  slotStatus: fileB.status,
                  slotProgress: fileB.progressPercent,
                  slotProgressLabel: fileB.progressStatus,
                  slotError: fileB.errorMessage,
                  slotResult: fileB.result,
                  onPick: pickFileB,
                  onClear: clearSelectionB,
                  onRun: runHashB,
                },
              ] as const
            ).map((slot) => (
              <PageSection
                key={slot.slotLabel}
                title={slot.slotLabel}
                description={`Drop or choose ${slot.slotLabel} to compute digests.`}
                actions={
                  <Button
                    variant="secondary"
                    size="sm"
                    leadingIcon={ShieldCheck}
                    onClick={slot.onRun}
                    loading={slot.slotStatus === "loading"}
                    disabled={!slot.selectedPath || !isDesktopRuntime || slot.slotStatus === "loading"}
                    className="min-h-11 lg:min-h-0"
                  >
                    Hash {slot.slotLabel}
                  </Button>
                }
              >
                <div className="space-y-3">
                  <HashFileDropZone
                    selectedFilePath={slot.selectedPath}
                    selectedFileName={slot.selectedName}
                    isDragActive={isWindowDragActive}
                    disabled={slot.slotStatus === "loading"}
                    onPick={slot.onPick}
                    onClear={slot.onClear}
                  />
                  <ProgressBar
                    label={slot.slotProgressLabel}
                    value={slot.slotProgress}
                    tone={slot.slotStatus === "error" ? "amber" : "cyan"}
                  />
                  {slot.slotError ? (
                    <ErrorBanner title={`${slot.slotLabel} failed`} message={slot.slotError} icon={ShieldX} />
                  ) : null}
                  {slot.slotResult ? (
                    <ResultCard
                      title={`${slot.slotLabel} Summary`}
                      rows={[
                        { label: "File name", value: slot.slotResult.fileName },
                        { label: "File size", value: `${slot.slotResult.fileSize.toLocaleString("en-US")} bytes`, mono: true },
                      ]}
                    />
                  ) : null}
                </div>
              </PageSection>
            ))}
          </div>

          <PageSection
            title="Comparison Verdict"
            description="Algorithm-by-algorithm digest parity between File A and File B."
            actions={
              <VerdictBadge verdict={dualComparison.status} />
            }
          >
            {result || fileB.result ? (
              <div className="grid gap-3 xl:grid-cols-3">
                {COMPARE_ALGORITHMS.map(({ key, label }) => {
                  const valA = result?.[key as keyof HashResultResponse] as string | undefined;
                  const valB = fileB.result?.[key as keyof HashResultResponse] as string | undefined;
                  const stateForAlgo =
                    dualComparison.status === "idle"
                      ? "idle"
                      : dualComparison.matches[key]
                        ? "match"
                        : "mismatch";
                  return (
                    <div key={key} className="surface-panel-alt space-y-2.5 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-(--text-primary)">{label}</span>
                        <VerdictBadge verdict={stateForAlgo} compact />
                      </div>
                      <div className="space-y-2">
                        <DigestRow
                          label="A"
                          value={valA}
                          onCopy={() => void copyHashValue(`File A ${label}`, valA)}
                        />
                        <DigestRow
                          label="B"
                          value={valB}
                          onCopy={() => void copyHashValue(`File B ${label}`, valB)}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <EmptyState
                icon={GitCompareArrows}
                title="No comparison digests yet"
                description="Select File A and File B, then click Compare Both Files."
              />
            )}
          </PageSection>
        </div>
      )}
    </div>
  );
}

function VerdictBadge({
  verdict,
  compact = false,
}: {
  verdict: "idle" | "match" | "mismatch";
  compact?: boolean;
}) {
  const Icon = verdict === "match" ? CheckCircle2 : verdict === "mismatch" ? ShieldX : Clock;
  const label = verdict === "match" ? "Match" : verdict === "mismatch" ? "Mismatch" : "Pending";
  const style =
    verdict === "match"
      ? {
          backgroundColor: "var(--status-ok-bg)",
          borderColor: "var(--status-ok-border)",
          color: "var(--status-ok-text)",
        }
      : verdict === "mismatch"
        ? {
            backgroundColor: "var(--status-danger-bg)",
            borderColor: "var(--status-danger-border)",
            color: "var(--status-danger-text)",
          }
        : undefined;

  return (
    <span
      style={style}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border font-semibold",
        compact ? "px-2 py-0.5 text-[11px]" : "px-3 py-1 text-xs",
        verdict === "idle" && "border-(--border-subtle) bg-(--surface-inset) text-(--text-muted)",
      )}
    >
      <Icon className="size-3.5" />
      {label}
    </span>
  );
}

function DigestRow({
  label,
  value,
  onCopy,
}: {
  label: string;
  value?: string;
  onCopy: () => void;
}) {
  return (
    <div className="rounded-lg border bg-(--surface-inset) p-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold text-(--text-muted)">File {label}</span>
        <button
          type="button"
          onClick={onCopy}
          disabled={!value}
          aria-label={`Copy File ${label} digest`}
          className="inline-flex min-h-11 items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium text-(--text-secondary) transition hover:bg-(--surface-hover) hover:text-(--text-primary) disabled:cursor-not-allowed disabled:opacity-50 lg:min-h-0"
        >
          <ClipboardCopy className="size-3" />
          Copy
        </button>
      </div>
      <div className="mt-1 break-all font-mono text-[11px] leading-4 text-(--text-primary)">
        {value || "Pending"}
      </div>
    </div>
  );
}
