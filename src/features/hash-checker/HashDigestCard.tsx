import { CheckCircle2, ClipboardCopy, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";

interface HashDigestCardProps {
  label: string;
  value?: string;
  compareStatus: "idle" | "match" | "not-match";
  onCopy: () => void;
}

export function HashDigestCard({ label, value, compareStatus, onCopy }: HashDigestCardProps) {
  const statusLabel =
    compareStatus === "match" ? "Match" : compareStatus === "not-match" ? "No match" : "Waiting for reference";
  const statusStyle =
    compareStatus === "match"
      ? {
          backgroundColor: "var(--status-ok-bg)",
          borderColor: "var(--status-ok-border)",
          color: "var(--status-ok-text)",
        }
      : compareStatus === "not-match"
        ? {
            backgroundColor: "var(--status-danger-bg)",
            borderColor: "var(--status-danger-border)",
            color: "var(--status-danger-text)",
          }
        : undefined;

  return (
    <div className="surface-panel-alt p-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-xs font-semibold text-(--text-muted)">{label}</div>
          <div
            style={statusStyle}
            className={cn(
              "mt-2 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider",
              compareStatus === "idle" && "border-(--border-subtle) bg-(--surface-inset) text-(--text-muted)",
            )}
          >
            {compareStatus === "match" ? <CheckCircle2 className="size-3.5" /> : compareStatus === "not-match" ? <ShieldAlert className="size-3.5" /> : null}
            {statusLabel}
          </div>
        </div>
        <Button variant="outline" size="sm" leadingIcon={ClipboardCopy} onClick={onCopy} disabled={!value}>
          Copy
        </Button>
      </div>
      <div className="mt-3 rounded-lg border bg-(--surface-inset) p-2.5">
        <div className="break-all font-mono text-[12px] leading-5 text-(--text-primary)">
          {value || "No digest yet."}
        </div>
      </div>
    </div>
  );
}
