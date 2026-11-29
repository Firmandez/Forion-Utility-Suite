import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Link2,
  ListChecks,
  ListPlus,
  Loader2,
  Play,
  RotateCcw,
  Square,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { EmptyState } from "@/components/common/EmptyState";
import { ErrorBanner } from "@/components/common/ErrorBanner";
import { PageSection } from "@/components/common/PageSection";
import { Button } from "@/components/ui/Button";
import { CompactTabs, type CompactTabItem } from "@/components/ui/CompactTabs";
import { Input } from "@/components/ui/Input";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { TextArea } from "@/components/ui/TextArea";
import type { YtdlpPlaylistInfo } from "@/types/app";
import type {
  DownloadQueueItem,
  DownloadQueueItemStatus,
} from "./youtube-downloader.types";
import { isValidUrl } from "./youtube-downloader.utils";

type BatchTab = "urls" | "playlist";

const BATCH_TAB_ITEMS: CompactTabItem<BatchTab>[] = [
  { id: "urls", label: "Batch URLs", icon: Link2 },
  { id: "playlist", label: "Playlist", icon: ListChecks },
];

interface BatchQueuePanelProps {
  batchInput: string;
  playlistUrl: string;
  playlistInfo: YtdlpPlaylistInfo | null;
  isLoadingPlaylist: boolean;
  playlistError: string | null;
  selectedPlaylistIds: string[];
  queue: DownloadQueueItem[];
  isQueueRunning: boolean;
  isSingleDownloading: boolean;
  ytdlpAvailable: boolean;
  outputFolder: string;
  onBatchInputChange: (value: string) => void;
  onPlaylistUrlChange: (value: string) => void;
  onEnqueueBatchUrls: () => void;
  onLoadPlaylist: () => void;
  onTogglePlaylistEntry: (id: string) => void;
  onSelectAllPlaylist: () => void;
  onDeselectAllPlaylist: () => void;
  onEnqueueSelectedPlaylist: () => void;
  onStartQueue: () => void;
  onCancelQueue: () => void;
  onRetryItem: (id: string) => void;
  onRemoveItem: (id: string) => void;
  onClearCompleted: () => void;
}

function getQueueStatusBadge(status: DownloadQueueItemStatus) {
  switch (status) {
    case "downloading":
      return {
        label: "Downloading",
        icon: Loader2,
        bg: "var(--status-info-bg, var(--accent-surface))",
        border: "var(--status-info-border, var(--accent))",
        color: "var(--status-info-text, var(--accent-text))",
        spin: true,
      };
    case "completed":
      return {
        label: "Completed",
        icon: CheckCircle2,
        bg: "var(--status-ok-bg)",
        border: "var(--status-ok-border)",
        color: "var(--status-ok-text)",
        spin: false,
      };
    case "failed":
      return {
        label: "Failed",
        icon: XCircle,
        bg: "var(--status-danger-bg)",
        border: "var(--status-danger-border)",
        color: "var(--status-danger-text)",
        spin: false,
      };
    case "cancelled":
      return {
        label: "Cancelled",
        icon: AlertTriangle,
        bg: "var(--status-warn-bg)",
        border: "var(--status-warn-border)",
        color: "var(--status-warn-text)",
        spin: false,
      };
    case "pending":
    default:
      return {
        label: "Queued",
        icon: Clock,
        bg: "var(--surface-3)",
        border: "var(--border-subtle)",
        color: "var(--text-secondary)",
        spin: false,
      };
  }
}

export function BatchQueuePanel({
  batchInput,
  playlistUrl,
  playlistInfo,
  isLoadingPlaylist,
  playlistError,
  selectedPlaylistIds,
  queue,
  isQueueRunning,
  isSingleDownloading,
  ytdlpAvailable,
  outputFolder,
  onBatchInputChange,
  onPlaylistUrlChange,
  onEnqueueBatchUrls,
  onLoadPlaylist,
  onTogglePlaylistEntry,
  onSelectAllPlaylist,
  onDeselectAllPlaylist,
  onEnqueueSelectedPlaylist,
  onStartQueue,
  onCancelQueue,
  onRetryItem,
  onRemoveItem,
  onClearCompleted,
}: BatchQueuePanelProps) {
  const [activeTab, setActiveTab] = useState<BatchTab>("urls");

  const pendingCount = queue.filter((item) => item.status === "pending").length;
  const completedOrCancelledCount = queue.filter(
    (item) => item.status === "completed" || item.status === "cancelled",
  ).length;
  const canStartQueue =
    ytdlpAvailable && Boolean(outputFolder) && pendingCount > 0 && !isQueueRunning && !isSingleDownloading;

  return (
    <PageSection
      title="Batch & Playlist Queue"
      description="Queue multiple URLs or pick videos from a playlist using your current Download Options."
    >
      <div className="space-y-4">
        <CompactTabs items={BATCH_TAB_ITEMS} value={activeTab} onChange={setActiveTab} />

        {activeTab === "urls" ? (
          <div className="space-y-2.5">
            <TextArea
              label="Video URLs (one per line)"
              hint="Duplicate or non-HTTP lines are automatically filtered before queueing."
              placeholder={"https://www.youtube.com/watch?v=...\nhttps://www.youtube.com/watch?v=..."}
              value={batchInput}
              onChange={(e) => onBatchInputChange(e.target.value)}
              rows={4}
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                leadingIcon={ListPlus}
                onClick={onEnqueueBatchUrls}
                disabled={!batchInput.trim()}
                className="min-h-11 lg:min-h-0"
              >
                Add URLs to Queue
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-0 flex-1">
                <Input
                  label="Playlist URL"
                  placeholder="https://www.youtube.com/playlist?list=..."
                  value={playlistUrl}
                  onChange={(e) => onPlaylistUrlChange(e.target.value)}
                  disabled={isLoadingPlaylist}
                />
              </div>
              <Button
                type="button"
                variant="secondary"
                leadingIcon={ListChecks}
                onClick={onLoadPlaylist}
                loading={isLoadingPlaylist}
                disabled={!ytdlpAvailable || !isValidUrl(playlistUrl) || isLoadingPlaylist}
                className="min-h-11 lg:min-h-0"
              >
                Load Playlist
              </Button>
            </div>

            {playlistError ? (
              <ErrorBanner title="Playlist fetch failed" message={playlistError} icon={AlertTriangle} />
            ) : null}

            {playlistInfo ? (
              <div className="space-y-2.5 rounded-lg border bg-(--surface-2) p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-(--text-primary)">{playlistInfo.title}</div>
                    <div className="text-xs text-(--text-muted)">
                      {playlistInfo.totalCount > playlistInfo.entries.length
                        ? `Showing first ${playlistInfo.entries.length} of ${playlistInfo.totalCount} entries`
                        : `${playlistInfo.entries.length} entries loaded`}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={onSelectAllPlaylist}
                      className="min-h-11 lg:min-h-0"
                    >
                      Select all
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={onDeselectAllPlaylist}
                      className="min-h-11 lg:min-h-0"
                    >
                      Deselect all
                    </Button>
                  </div>
                </div>

                {playlistInfo.entries.length > 0 ? (
                  <div className="max-h-60 space-y-1.5 overflow-y-auto pr-1">
                    {playlistInfo.entries.map((entry, idx) => {
                      const checked = selectedPlaylistIds.includes(entry.id);
                      const checkboxId = `playlist-entry-${entry.id}-${idx}`;
                      return (
                        <label
                          key={`${entry.id}-${idx}`}
                          htmlFor={checkboxId}
                          className="flex cursor-pointer items-center gap-2.5 rounded-md border bg-(--surface-1) px-2.5 py-2 text-xs transition hover:border-(--border-strong)"
                        >
                          <input
                            id={checkboxId}
                            type="checkbox"
                            checked={checked}
                            onChange={() => onTogglePlaylistEntry(entry.id)}
                            className="size-4 shrink-0 accent-(--accent)"
                          />
                          <span className="min-w-0 flex-1 truncate font-medium text-(--text-primary)">
                            {entry.title}
                          </span>
                          {entry.durationString ? (
                            <span className="shrink-0 font-mono text-[11px] text-(--text-muted)">
                              {entry.durationString}
                            </span>
                          ) : null}
                        </label>
                      );
                    })}
                  </div>
                ) : (
                  <EmptyState
                    icon={ListChecks}
                    title="No playable entries found"
                    description="The playlist returned zero downloadable entries."
                  />
                )}

                <Button
                  type="button"
                  leadingIcon={ListPlus}
                  onClick={onEnqueueSelectedPlaylist}
                  disabled={selectedPlaylistIds.length === 0}
                  className="min-h-11 lg:min-h-0"
                >
                  Enqueue Selected ({selectedPlaylistIds.length})
                </Button>
              </div>
            ) : null}
          </div>
        )}

        <div className="space-y-2.5 border-t border-(--border-subtle) pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-(--text-secondary)">
              Queue ({queue.length} items, {pendingCount} pending)
            </div>
            <div className="flex flex-wrap gap-2">
              {isQueueRunning ? (
                <Button
                  type="button"
                  variant="secondary"
                  leadingIcon={Square}
                  onClick={onCancelQueue}
                  className="min-h-11 lg:min-h-0"
                >
                  Stop Queue
                </Button>
              ) : (
                <Button
                  type="button"
                  leadingIcon={Play}
                  onClick={onStartQueue}
                  disabled={!canStartQueue}
                  className="min-h-11 lg:min-h-0"
                >
                  Start Queue ({pendingCount})
                </Button>
              )}

              <Button
                type="button"
                variant="outline"
                leadingIcon={Trash2}
                onClick={onClearCompleted}
                disabled={completedOrCancelledCount === 0}
                className="min-h-11 lg:min-h-0"
              >
                Clear finished
              </Button>
            </div>
          </div>

          {!outputFolder && queue.length > 0 ? (
            <div className="text-xs text-(--status-warn-text)">
              Choose an output folder above or in Settings before starting the queue.
            </div>
          ) : null}

          {queue.length === 0 ? (
            <EmptyState
              icon={ListChecks}
              title="Download queue is empty"
              description="Add URLs one per line, load a playlist, or click Add to Queue in Download Options."
            />
          ) : (
            <div className="space-y-2">
              {queue.map((item) => {
                const badge = getQueueStatusBadge(item.status);
                const BadgeIcon = badge.icon;
                return (
                  <div
                    key={item.id}
                    className="space-y-2 rounded-lg border bg-(--surface-2) p-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-semibold text-(--text-primary)">
                          {item.title}
                        </div>
                        <div className="truncate font-mono text-[11px] text-(--text-muted)">
                          {item.url}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <span
                          className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium"
                          style={{
                            backgroundColor: badge.bg,
                            borderColor: badge.border,
                            color: badge.color,
                          }}
                        >
                          <BadgeIcon className={badge.spin ? "size-3 animate-spin" : "size-3"} />
                          {badge.label}
                        </span>

                        {(item.status === "failed" || item.status === "cancelled") && !isQueueRunning ? (
                          <button
                            type="button"
                            onClick={() => onRetryItem(item.id)}
                            aria-label={`Retry ${item.title}`}
                            className="inline-flex min-h-11 items-center gap-1 rounded-md border bg-(--surface-1) px-2.5 py-1 text-xs font-medium text-(--text-secondary) transition hover:border-(--border-strong) hover:text-(--text-primary) lg:min-h-0"
                          >
                            <RotateCcw className="size-3.5" />
                            Retry
                          </button>
                        ) : null}

                        {item.status !== "downloading" ? (
                          <button
                            type="button"
                            onClick={() => onRemoveItem(item.id)}
                            aria-label={`Remove ${item.title}`}
                            className="inline-flex min-h-11 items-center justify-center rounded-md border bg-(--surface-1) px-2 py-1 text-xs text-(--text-secondary) transition hover:border-(--border-strong) hover:text-(--text-primary) lg:min-h-0"
                          >
                            <X className="size-3.5" />
                          </button>
                        ) : null}
                      </div>
                    </div>

                    {item.status === "downloading" ? (
                      <div className="space-y-1">
                        <ProgressBar
                          label={`Downloading (${item.speed !== "-" ? `${item.speed} · ETA ${item.eta}` : "connecting"})`}
                          value={item.progress}
                          tone="teal"
                        />
                      </div>
                    ) : null}

                    {item.error ? (
                      <div className="text-xs text-(--status-danger-text)">{item.error}</div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </PageSection>
  );
}
