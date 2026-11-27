import { CheckCircle2, CircleAlert, ClipboardCopy, Clock3, Eraser, RefreshCcw } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { notify } from "@/components/ui/Toast";
import { copyText } from "@/lib/clipboard";
import { DeveloperToolCard } from "./DeveloperToolCard";
import { convertTimestampInput, getCurrentTimestampPreset } from "./developer-tools.utils";

interface TimestampConverterPanelProps {
  className?: string;
}

export function TimestampConverterPanel({ className }: TimestampConverterPanelProps) {
  const [inputValue, setInputValue] = useState(getCurrentTimestampPreset);
  const result = convertTimestampInput(inputValue);

  const handleUseNow = () => {
    setInputValue(getCurrentTimestampPreset());
      notify.success("Timestamp updated", "Input filled with the current time in Unix milliseconds.");
  };

  const handleCopy = async () => {
    if (result.state !== "ready" || !result.copyValue) {
      notify.error("No result", "Enter a valid timestamp before copying the result.");
      return;
    }

    try {
      await copyText(result.copyValue);
      notify.success("Timestamp copied", "All time formats were copied to the clipboard.");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Clipboard is not available.";
      notify.error("Copy failed", message);
    }
  };

  const handleClear = () => {
    setInputValue("");
    notify.info("Timestamp cleared", "Timestamp input and conversion results have been cleared.");
  };

  return (
    <DeveloperToolCard
      title="Timestamp Converter"
      description="Convert Unix timestamps or date strings into common time formats."
      icon={Clock3}
      className={className}
      actions={
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" leadingIcon={RefreshCcw} onClick={handleUseNow}>
            Use current time
          </Button>
          <Button variant="secondary" size="sm" leadingIcon={ClipboardCopy} onClick={handleCopy} disabled={result.state !== "ready"}>
            Copy result
          </Button>
          <Button variant="ghost" size="sm" leadingIcon={Eraser} onClick={handleClear}>
            Clear
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        <Input
          label="Timestamp or date string"
          hint="Examples: 1716449923000, 1716449923, or ISO date."
          placeholder="Enter Unix seconds, milliseconds, or an ISO date string..."
          value={inputValue}
          onChange={(event) => setInputValue(event.target.value)}
        />

        {result.state === "error" ? (
          <StatusNotice
            tone="error"
            title="Invalid timestamp format"
            description={result.errorMessage ?? "Timestamp could not be processed."}
          />
        ) : result.state === "ready" ? (
          <>
            <StatusNotice
              tone="success"
              title="Timestamp ready"
              description={`Input detected as ${result.sourceLabel} and converted into multiple time formats.`}
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <MetricCard label="Detected input" value={result.sourceLabel ?? "-"} mono={false} />
              <MetricCard label="Unix seconds" value={result.unixSeconds ?? "-"} />
              <MetricCard label="Unix milliseconds" value={result.unixMilliseconds ?? "-"} />
              <MetricCard label="ISO 8601" value={result.isoString ?? "-"} mono={false} />
              <MetricCard label="UTC" value={result.utcTime ?? "-"} mono={false} />
              <MetricCard label="Local time" value={result.localTime ?? "-"} mono={false} />
            </div>
          </>
        ) : (
          <StatusNotice
            tone="idle"
            title="Waiting for input"
            description="Paste a timestamp or date string to see instant conversion results."
          />
        )}
      </div>
    </DeveloperToolCard>
  );
}

function MetricCard({
  label,
  value,
  mono = true,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="rounded-lg border bg-(--surface-inset) p-2.5">
      <div className="text-xs font-medium text-(--text-muted)">{label}</div>
      <div className={`mt-2 break-words text-sm text-(--text-primary) ${mono ? "font-mono tabular-nums" : ""}`}>{value}</div>
    </div>
  );
}

function StatusNotice({
  tone,
  title,
  description,
}: {
  tone: "success" | "error" | "idle";
  title: string;
  description: string;
}) {
  const Icon = tone === "success" ? CheckCircle2 : CircleAlert;
  const noticeStyle =
    tone === "success"
      ? {
          backgroundColor: "var(--status-ok-bg)",
          borderColor: "var(--status-ok-border)",
          color: "var(--text-secondary)",
        }
      : tone === "error"
        ? {
            backgroundColor: "var(--status-danger-bg)",
            borderColor: "var(--status-danger-border)",
            color: "var(--status-danger-text)",
          }
        : undefined;
  const iconColor =
    tone === "success"
      ? "var(--status-ok-text)"
      : tone === "error"
        ? "var(--status-danger-text)"
        : "var(--accent-text)";

  return (
    <div
      style={noticeStyle}
      className={`rounded-lg border p-3 ${tone === "idle" ? "border-(--border-subtle) bg-(--surface-2) text-(--text-secondary)" : ""}`}
    >
      <div className="flex items-start gap-3">
        <Icon className="mt-0.5 size-4 shrink-0" style={{ color: iconColor }} />
        <div>
          <div className="text-sm font-semibold text-(--text-primary)">{title}</div>
          <div className="mt-1 text-xs leading-4">{description}</div>
        </div>
      </div>
    </div>
  );
}
