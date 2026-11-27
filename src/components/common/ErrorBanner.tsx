import type { LucideIcon } from "lucide-react";
import { ShieldAlert } from "lucide-react";

interface ErrorBannerProps {
  title: string;
  message: string;
  icon?: LucideIcon;
}

export function ErrorBanner({ title, message, icon: Icon = ShieldAlert }: ErrorBannerProps) {
  return (
    <div
      className="rounded-xl border p-3"
      style={{
        backgroundColor: "var(--status-danger-bg)",
        borderColor: "var(--status-danger-border)",
      }}
    >
      <div className="flex items-start gap-3">
        <Icon className="mt-0.5 size-5 shrink-0" style={{ color: "var(--status-danger-text)" }} />
        <div>
          <div className="text-sm font-semibold text-(--text-primary)">{title}</div>
          <div className="mt-1 text-sm leading-5" style={{ color: "var(--status-danger-text)" }}>{message}</div>
        </div>
      </div>
    </div>
  );
}
