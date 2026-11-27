import {
  Cpu,
  Globe,
  Laptop,
  Network,
  RefreshCw,
  Search,
  Terminal,
  Tag,
} from "lucide-react";
import { startTransition, useDeferredValue, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { EmptyState } from "@/components/common/EmptyState";
import { FeatureCard } from "@/components/common/FeatureCard";
import { PageSection } from "@/components/common/PageSection";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { toolCatalog } from "@/data/toolCatalog";
import { cn } from "@/lib/utils";
import type { AppBootstrapState, DashboardFilter } from "@/types/app";
import { useDashboardSystemInfo } from "@/hooks/useDashboardSystemInfo";

const dashboardFilters: DashboardFilter[] = [
  "All",
  "Generator",
  "Converter",
  "PDF",
  "Text",
  "Network",
  "Advanced",
  "File Tools",
];

const filterLabels: Record<DashboardFilter, string> = {
  All: "All",
  Generator: "Generator",
  Converter: "Converter",
  PDF: "PDF",
  Text: "Text",
  Network: "Network",
  Advanced: "Advanced",
  "File Tools": "File",
};

const dashboardSections: { label: string; ids: string[] }[] = [
  {
    label: "Files & Media",
    ids: ["image-converter", "pdf-tools", "hash-checker", "youtube-downloader"],
  },
  {
    label: "Text & Generators",
    ids: ["qr-generator", "text-utilities"],
  },
  {
    label: "Network & Advanced",
    ids: ["network-toolkit", "developer-tools"],
  },
];



export function DashboardOverview() {
  const [searchQuery, setSearchQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<DashboardFilter>("All");
  const deferredQuery = useDeferredValue(searchQuery).trim().toLowerCase();
  const dashboardFeatures = toolCatalog.filter((feature) => feature.id !== "settings");

  const bootstrap = useOutletContext<AppBootstrapState>();
  const isDesktopRuntime = bootstrap.source === "rust";
  const sys = useDashboardSystemInfo(bootstrap);

  const filteredFeatures = dashboardFeatures.filter((feature) => {
    const matchesCategory = activeFilter === "All" || feature.category === activeFilter;

    if (!matchesCategory) {
      return false;
    }

    if (!deferredQuery) {
      return true;
    }

    return [
      feature.title,
      feature.description,
      feature.category,
      feature.summary,
      ...feature.keywords,
    ]
      .join(" ")
      .toLowerCase()
      .includes(deferredQuery);
  });

  const isGroupedView = activeFilter === "All" && !deferredQuery;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex flex-wrap gap-2">
          {dashboardFilters.map((filter) => (
            <button
              key={filter}
              type="button"
              aria-pressed={activeFilter === filter}
              onClick={() => {
                startTransition(() => setActiveFilter(filter));
              }}
              className={cn(
                "min-h-11 cursor-pointer rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--accent) lg:min-h-0",
                activeFilter === filter
                  ? "border-(--accent) bg-(--accent) text-(--on-accent)"
                  : "border-(--border-subtle) bg-(--surface-2) text-(--text-secondary) hover:border-(--border-strong) hover:bg-(--surface-hover) hover:text-(--text-primary)",
              )}
            >
              {filterLabels[filter]}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-3">
          <div className="w-full sm:w-64">
            <Input
              aria-label="Search utilities"
              placeholder="Search tools..."
              icon={Search}
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
            />
          </div>
          <div className="shrink-0 font-mono text-xs tabular-nums text-(--text-muted)">
            {filteredFeatures.length} {filteredFeatures.length === 1 ? "tool" : "tools"}
          </div>
        </div>
      </div>

      {filteredFeatures.length > 0 ? (
        isGroupedView ? (
          <div className="space-y-4">
            {dashboardSections.map((section) => {
              const items = section.ids
                .map((id) => dashboardFeatures.find((feature) => feature.id === id))
                .filter((feature): feature is NonNullable<typeof feature> => Boolean(feature));

              if (items.length === 0) {
                return null;
              }

              return (
                <section key={section.label} aria-label={section.label} className="space-y-2">
                  <h2 className="text-xs font-semibold text-(--text-muted)">{section.label}</h2>
                  <div className="grid gap-2.5 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                    {items.map((feature) => (
                      <FeatureCard key={feature.id} feature={feature} hideCategory />
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        ) : (
          <div className="grid gap-2.5 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {filteredFeatures.map((feature) => (
              <FeatureCard key={feature.id} feature={feature} />
            ))}
          </div>
        )
      ) : (
        <EmptyState
          icon={Search}
          title="No tools found"
          description="Try different keywords or change the category filter."
          action={
            <div className="flex flex-wrap justify-center gap-3">
              <Button
                variant="secondary"
                onClick={() => {
                  startTransition(() => setSearchQuery(""));
                }}
              >
                Clear search
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  startTransition(() => setActiveFilter("All"));
                }}
              >
                Show all
              </Button>
            </div>
          }
        />
      )}

      <PageSection
        title="System & Runtime Status"
        description="Host hardware, local network interface, and active runtime mode."
        actions={
          isDesktopRuntime && (
            <Button
              variant="outline"
              size="sm"
              leadingIcon={RefreshCw}
              onClick={sys.reload}
              disabled={sys.status === "loading"}
            >
              Refresh
            </Button>
          )
        }
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {/* Card 1: Host System */}
          <div className="rounded-lg border border-(--border-subtle) bg-(--surface-2) p-3 transition hover:border-(--border-strong)">
            <div className="flex items-center gap-2.5">
              <div
                className="flex size-8 items-center justify-center rounded-lg border"
                style={{
                  backgroundColor: "var(--status-info-bg)",
                  borderColor: "var(--status-info-border)",
                  color: "var(--status-info-text)",
                }}
              >
                <Laptop className="size-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-medium text-(--text-muted)">Host System</div>
                <div className="mt-0.5 truncate text-sm font-semibold text-(--text-primary)" title={sys.systemInfo?.os || bootstrap.data.platformLabel}>
                  {sys.systemInfo?.os || bootstrap.data.platformLabel}
                </div>
                <div className="mt-0.5 flex items-center gap-1.5 font-mono text-xs text-(--text-muted)">
                  <Cpu className="size-3" aria-hidden="true" />
                  {sys.systemInfo?.architecture || (isDesktopRuntime ? "Loading..." : "Browser preview")}
                </div>
              </div>
            </div>
          </div>

          {/* Card 2: Local Network */}
          <div className="rounded-lg border border-(--border-subtle) bg-(--surface-2) p-3 transition hover:border-(--border-strong)">
            <div className="flex items-center gap-2.5">
              <div
                className="flex size-8 items-center justify-center rounded-lg border"
                style={{
                  backgroundColor: "var(--status-ok-bg)",
                  borderColor: "var(--status-ok-border)",
                  color: "var(--status-ok-text)",
                }}
              >
                <Network className="size-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-medium text-(--text-muted)">Local Network</div>
                <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-(--text-primary)">
                  {sys.localIp?.localIp || (isDesktopRuntime ? "Loading IP..." : "Desktop required")}
                </div>
                <div className="mt-0.5 flex items-center gap-1.5 font-mono text-xs tabular-nums text-(--text-muted)">
                  <Globe className="size-3" aria-hidden="true" />
                  Gateway: {sys.localIp?.defaultGateway || (isDesktopRuntime ? "Loading..." : "N/A")}
                </div>
              </div>
            </div>
          </div>

          {/* Card 3: Forion Suite Runtime */}
          <div className="rounded-lg border border-(--border-subtle) bg-(--surface-2) p-3 transition hover:border-(--border-strong)">
            <div className="flex items-center gap-2.5">
              <div className="flex size-8 items-center justify-center rounded-lg border border-(--border-strong) bg-(--secondary) text-(--on-secondary)">
                <Terminal className="size-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-medium text-(--text-muted)">Application Runtime</div>
                <div className="mt-0.5 flex items-center gap-1.5 font-mono text-sm font-semibold tabular-nums text-(--text-primary)">
                  <Tag className="size-3.5" aria-hidden="true" />
                  Forion v{bootstrap.data.version}
                </div>
                <div className="mt-0.5 text-xs text-(--text-secondary)">
                  {isDesktopRuntime ? bootstrap.data.backendMode : "Browser preview (limited local I/O)"}
                </div>
              </div>
            </div>
          </div>
        </div>
      </PageSection>
    </div>
  );
}
