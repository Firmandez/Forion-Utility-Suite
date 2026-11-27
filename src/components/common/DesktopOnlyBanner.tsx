import { Info } from "lucide-react";

interface DesktopOnlyBannerProps {
  featureName: string;
}

export function DesktopOnlyBanner({ featureName }: DesktopOnlyBannerProps) {
  return (
    <div
      role="status"
      className="rounded-xl border p-3"
      style={{
        backgroundColor: "var(--status-info-bg)",
        borderColor: "var(--status-info-border)",
      }}
    >
      <div className="flex items-start gap-3">
        <Info className="mt-0.5 size-4 shrink-0" style={{ color: "var(--status-info-text)" }} aria-hidden="true" />
        <div>
          <div className="text-sm font-semibold text-(--text-primary)">Desktop app required</div>
          <div className="mt-0.5 text-xs leading-4 text-(--text-secondary)">
            {featureName} requires native desktop access. Open Forion as a desktop app to run local file operations.
          </div>
        </div>
      </div>
    </div>
  );
}
