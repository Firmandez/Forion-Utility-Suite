import { cn } from "@/lib/utils";

interface ProgressBarProps {
  label?: string;
  value: number;
  showValue?: boolean;
  tone?: "cyan" | "teal" | "amber";
  className?: string;
}

const toneClassMap = {
  cyan: "bg-(--primary)",
  teal: "bg-emerald-500",
  amber: "bg-amber-500",
};

export function ProgressBar({
  label,
  value,
  showValue = true,
  tone = "cyan",
  className,
}: ProgressBarProps) {
  const safeValue = Math.min(Math.max(Math.round(value), 0), 100);

  return (
    <div className={cn("space-y-1.5", className)}>
      {label ? (
        <div className="flex items-center justify-between gap-3 text-xs">
          <span className="font-medium text-(--text-secondary)">{label}</span>
          {showValue ? <span className="font-mono text-[11px] tabular-nums text-(--text-muted)">{safeValue}%</span> : null}
        </div>
      ) : null}
      <div className="h-2 overflow-hidden rounded-full bg-(--surface-3)">
        <div
          className={cn("h-full rounded-full transition-[width] duration-300", toneClassMap[tone])}
          style={{ width: `${safeValue}%` }}
        />
      </div>
    </div>
  );
}
