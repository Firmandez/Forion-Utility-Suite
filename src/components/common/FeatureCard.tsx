import { Link } from "react-router-dom";
import type { ToolDefinition } from "@/types/app";

interface FeatureCardProps {
  feature: ToolDefinition;
  hideCategory?: boolean;
}

export function FeatureCard({ feature, hideCategory = false }: FeatureCardProps) {
  const Icon = feature.icon;

  return (
    <Link
      to={feature.path}
      className="group surface-panel-alt relative flex h-full min-h-[124px] flex-col justify-between p-3.5 transition duration-150 hover:border-(--primary) hover:bg-(--surface-3) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--accent)"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex size-8 items-center justify-center rounded-lg border border-(--border-strong) bg-(--accent-surface) text-(--accent-text)">
          <Icon className="size-4" aria-hidden="true" />
        </div>
        {!hideCategory ? (
          <span className="rounded-md border border-(--border-subtle) bg-(--surface-1) px-2 py-0.5 text-[11px] font-medium text-(--text-muted)">
            {feature.category}
          </span>
        ) : null}
      </div>
      <div className="mt-3">
        <h3 className="text-[15px] font-semibold text-(--text-primary) group-hover:text-(--accent-text)">
          {feature.title}
        </h3>
        <p className="mt-1 line-clamp-2 text-xs leading-4 text-(--text-secondary)">{feature.description}</p>
      </div>
    </Link>
  );
}
