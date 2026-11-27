import { CheckCircle2, CircleAlert, ClipboardCopy, Eraser, Palette } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { notify } from "@/components/ui/Toast";
import { copyText } from "@/lib/clipboard";
import { DeveloperToolCard } from "./DeveloperToolCard";
import { convertColorValue } from "./developer-tools.utils";

interface ColorConverterPanelProps {
  className?: string;
}

export function ColorConverterPanel({ className }: ColorConverterPanelProps) {
  const [inputValue, setInputValue] = useState("#0EA5E9");
  const result = convertColorValue(inputValue);

  const handleCopy = async () => {
    if (result.state !== "ready" || !result.copyValue) {
      notify.error("No result", "Enter a valid color before copying conversion results.");
      return;
    }

    try {
      await copyText(result.copyValue);
      notify.success("Color copied", "HEX, RGB, and HSL conversion results copied.");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Clipboard is not available.";
      notify.error("Copy failed", message);
    }
  };

  const handleClear = () => {
    setInputValue("");
    notify.info("Color input cleared", "Color input and conversion results have been cleared.");
  };

  return (
    <DeveloperToolCard
      title="Color Converter"
      description="Convert colors between HEX, RGB, and HSL with preview."
      icon={Palette}
      className={className}
      actions={
        <div className="flex flex-wrap gap-2">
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
          label="Color input"
          hint="Examples: #0ea5e9, rgb(...), or hsl(...)."
          value={inputValue}
          onChange={(event) => setInputValue(event.target.value)}
          placeholder="Enter HEX, RGB, or HSL..."
        />

        {result.state === "error" ? (
          <ColorNotice tone="error" title="Invalid color format" description={result.errorMessage ?? "Color input was not recognized."} />
        ) : result.state === "ready" ? (
          <>
            <ColorNotice
              tone="success"
              title="Color ready"
              description={`Input recognized as ${result.inputFormat} and converted to the other formats.`}
            />
            <div className="grid gap-3 xl:grid-cols-[160px_1fr]">
              <div
                className="min-h-[130px] rounded-xl border border-(--border-strong)"
                style={{
                  backgroundColor: result.swatch,
                }}
              />
              <div className="grid gap-3">
                <ColorMetric label="Detected format" value={result.inputFormat ?? "-"} />
                <ColorMetric label="HEX" value={result.hex ?? "-"} />
                <ColorMetric label="RGB" value={result.rgb ?? "-"} />
                <ColorMetric label="HSL" value={result.hsl ?? "-"} />
              </div>
            </div>
          </>
        ) : (
          <ColorNotice tone="idle" title="Waiting for color" description="Enter a color in HEX, RGB, or HSL format to see conversion results." />
        )}
      </div>
    </DeveloperToolCard>
  );
}

function ColorMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border bg-(--surface-inset) p-2.5">
      <div className="text-xs font-medium text-(--text-muted)">{label}</div>
      <div className="mt-2 break-words font-mono text-sm text-(--text-primary)">{value}</div>
    </div>
  );
}

function ColorNotice({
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
        <Icon className="mt-0.5 size-5 shrink-0" style={{ color: iconColor }} />
        <div>
          <div className="text-sm font-semibold text-(--text-primary)">{title}</div>
          <div className="mt-1 text-xs leading-4">{description}</div>
        </div>
      </div>
    </div>
  );
}
