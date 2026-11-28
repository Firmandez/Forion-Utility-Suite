import {
  AppWindow,
  Cpu,
  ExternalLink,
  FolderSearch2,
  FolderX,
  Info,
  RefreshCw,
  Scale,
  Settings2,
  Tag,
} from "lucide-react";
import { useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { useOutletContext } from "react-router-dom";
import { useShell } from "@/app/providers/ShellProvider";
import { PageSection } from "@/components/common/PageSection";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Toggle } from "@/components/ui/Toggle";
import { notify } from "@/components/ui/Toast";
import { githubProfileUrl } from "@/services/settings-store";
import type { AppBootstrapState, ThemeMode } from "@/types/app";
import { openExternalUrl } from "@/lib/tauri";

const themeModeOptions = [
  { value: "system", label: "System" },
  { value: "dark", label: "Dark" },
  { value: "light", label: "Light" },
];

function formatUpdaterErrorMessage(error: unknown) {
  const rawMessage = error instanceof Error ? error.message : String(error ?? "An unexpected error occurred.");
  const normalized = rawMessage.toLowerCase();

  if (normalized.includes("404") || normalized.includes("not found")) {
    return "The update manifest (latest.json) or installer asset returned 404. Check the published GitHub Release assets.";
  }

  if (normalized.includes("signature") || normalized.includes("verify") || normalized.includes("pubkey")) {
    return "The updater could not verify the installer signature against latest.json. Ensure the GitHub Release .sig matches the configured public key.";
  }

  if (normalized.includes("network") || normalized.includes("connection") || normalized.includes("dns") || normalized.includes("timed out")) {
    return "The update server could not be reached. Check your connection and try again.";
  }

  return rawMessage || "An unexpected error occurred.";
}

export function SettingsWorkspace() {
  const bootstrap = useOutletContext<AppBootstrapState>();
  const {
    settingsState,
    settings,
    themeMode,
    defaultOutputFolder,
    setThemeMode,
    setDefaultOutputFolder,
    updateWindowPreferences,
    resetAppSettings,
    reloadSettings,
  } = useShell();
  const isDesktopRuntime = bootstrap.source === "rust";
  const [checkingUpdate, setCheckingUpdate] = useState(false);

  const handleCheckForUpdates = async () => {
    if (!isDesktopRuntime) return;
    
    setCheckingUpdate(true);
    notify.info("Checking for updates", "Looking for the latest version of Forion...");
    
    try {
      const { check } = await import("@tauri-apps/plugin-updater");
      const { relaunch } = await import("@tauri-apps/plugin-process");

      let update;

      try {
        update = await check();
      } catch (error) {
        console.error("Failed to check for updates:", error);
        notify.error("Failed to check for updates", formatUpdaterErrorMessage(error));
        return;
      }

      if (update && update.available) {
        notify.success("Update Available", `Downloading version v${update.version} in the background...`);

        try {
          await update.downloadAndInstall();
        } catch (error) {
          console.error("Failed to download or install update:", error);
          notify.error("Failed to download update", formatUpdaterErrorMessage(error));
          return;
        }

        notify.success("Update Complete", "Relaunching Forion to apply changes...");

        try {
          await relaunch();
        } catch (error) {
          console.error("Failed to relaunch after update:", error);
          notify.error("Update installed", "Restart Forion manually to finish applying the update.");
        }
      } else {
        notify.success("Up to Date", "You are already using the latest version of Forion.");
      }
    } catch (error) {
      console.error("Unexpected updater error:", error);
      notify.error("Updater error", formatUpdaterErrorMessage(error));
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleThemeModeChange = async (value: ThemeMode) => {
    await setThemeMode(value);
    notify.success("Theme updated", `Forion now uses ${value} mode.`);
  };

  const handlePickDefaultFolder = async () => {
    if (!isDesktopRuntime) {
      notify.info("Open desktop app", "Output folder can only be selected from the Forion desktop app.");
      return;
    }

    try {
      const selection = await open({
        title: "Choose default output folder",
        multiple: false,
        directory: true,
      });

      if (typeof selection === "string") {
        await setDefaultOutputFolder(selection);
        notify.success("Output folder updated", "This folder will be used as the default output location.");
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not open the folder dialog.";
      notify.error("Folder selection failed", message);
    }
  };

  const handleClearDefaultFolder = async () => {
    await setDefaultOutputFolder("");
    notify.info("Output folder cleared", "Forion will ask for a destination folder when needed.");
  };

  const handleResetSettings = async () => {
    await resetAppSettings();
    notify.success("Settings reset", "Forion settings restored to defaults.");
  };

  return (
    <div className="space-y-4">
      {settingsState.status === "loading" ? (
        <PageSection title="Loading Settings" description="Just a moment, settings are loading.">
          <div className="grid gap-3 md:grid-cols-3">
            {Array.from({ length: 3 }).map((_, index) => (
              <div key={index} className="surface-panel-alt p-3">
                <div className="h-3 w-24 animate-pulse rounded-full bg-(--surface-3)" />
                <div className="mt-3 h-9 w-full animate-pulse rounded-xl bg-(--surface-3)" />
                <div className="mt-3 h-3 w-3/4 animate-pulse rounded-full bg-(--surface-3)" />
              </div>
            ))}
          </div>
        </PageSection>
      ) : (
        <>
          {settingsState.errorMessage ? (
            <div
              className="rounded-xl border p-3"
              style={{
                backgroundColor: "var(--status-warn-bg)",
                borderColor: "var(--status-warn-border)",
              }}
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex items-start gap-3">
                  <Info className="mt-0.5 size-4 shrink-0" style={{ color: "var(--status-warn-text)" }} />
                  <div>
                    <div className="text-sm font-semibold text-(--text-primary)">Settings recovered</div>
                    <div className="mt-1 text-xs leading-4" style={{ color: "var(--status-warn-text)" }}>
                      {settingsState.errorMessage}
                    </div>
                  </div>
                </div>
                <Button variant="outline" size="sm" leadingIcon={RefreshCw} onClick={() => void reloadSettings()}>
                  Reload
                </Button>
              </div>
            </div>
          ) : null}

          <div className="grid items-start gap-4 xl:grid-cols-[1fr_1fr]">
            <PageSection title="Appearance" description="Choose Forion's light, dark, or system theme.">
              <div className="space-y-3">
                <Select
                  label="Theme"
                  hint="Uses the Forion palette in dark or light mode."
                  options={themeModeOptions}
                  value={themeMode}
                  onChange={(event) => void handleThemeModeChange(event.target.value as ThemeMode)}
                />
              </div>
            </PageSection>

            <PageSection
              title="Output"
              description="Default folder for Image Converter and PDF Tools results."
              actions={
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" size="sm" leadingIcon={FolderSearch2} onClick={handlePickDefaultFolder}>
                    Choose folder
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    leadingIcon={FolderX}
                    onClick={handleClearDefaultFolder}
                    disabled={!defaultOutputFolder}
                    title={defaultOutputFolder ? "Clear default output folder" : "No output folder set"}
                  >
                    Clear
                  </Button>
                </div>
              }
            >
              <div className="space-y-3">
                <Input
                  label="Default output folder"
                  hint="If empty, Forion asks during export."
                  value={defaultOutputFolder}
                  placeholder="No default output folder set."
                  readOnly
                />
              </div>
            </PageSection>
          </div>

          <div className="grid items-start gap-4 xl:grid-cols-[1fr_1fr]">
            <PageSection
              title="Application"
              description="Basic Forion behavior."
              actions={
                <Button variant="outline" size="sm" leadingIcon={RefreshCw} onClick={handleResetSettings}>
                  Reset settings
                </Button>
              }
            >
              <div className="space-y-3">
                <Toggle
                  label="Remember window size and position"
                  hint="Reopen with the last window size."
                  checked={settings.windowPreferences.rememberWindowState}
                  onCheckedChange={(checked) => {
                    void updateWindowPreferences({ rememberWindowState: checked });
                    notify.success("Setting updated", checked ? "Window size will be remembered." : "Window size will no longer be remembered.");
                  }}
                />
                <Toggle
                  label="Restore maximized mode"
                  hint="Reopen maximized when previously maximized."
                  checked={settings.windowPreferences.restoreMaximizedWindow}
                  onCheckedChange={(checked) => {
                    void updateWindowPreferences({ restoreMaximizedWindow: checked });
                    notify.success("Setting updated", checked ? "Maximized mode will be restored." : "Maximized mode will no longer be restored.");
                  }}
                />
              </div>
            </PageSection>

            <PageSection title="About" description="App version and project information.">
              <div className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <AboutItem icon={AppWindow} label="App" value="Forion Utility Suite" />
                  <AboutItem icon={Tag} label="Version" value={bootstrap.data.version} />
                  <AboutItem icon={Scale} label="License" value="MIT License" />
                  <AboutItem icon={Cpu} label="Platform" value={bootstrap.data.platformLabel} />
                </div>

                <div className="flex flex-wrap gap-2">
                  {isDesktopRuntime && (
                    <Button
                      variant="outline"
                      size="sm"
                      leadingIcon={RefreshCw}
                      onClick={handleCheckForUpdates}
                      disabled={checkingUpdate}
                    >
                      {checkingUpdate ? "Checking..." : "Check for Updates"}
                    </Button>
                  )}
                  <a
                    href={githubProfileUrl}
                    onClick={(e) => {
                      e.preventDefault();
                      if (isDesktopRuntime) {
                        void openExternalUrl(githubProfileUrl);
                      } else {
                        window.open(githubProfileUrl, "_blank", "noopener,noreferrer");
                      }
                    }}
                    className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-[13px] font-semibold text-(--text-primary) transition hover:border-(--border-strong) hover:bg-(--surface-hover)"
                  >
                    <ExternalLink className="size-4" />
                    GitHub
                  </a>
                  <a
                    href="https://opensource.org/license/mit"
                    onClick={(e) => {
                      e.preventDefault();
                      const url = "https://opensource.org/license/mit";
                      if (isDesktopRuntime) {
                        void openExternalUrl(url);
                      } else {
                        window.open(url, "_blank", "noopener,noreferrer");
                      }
                    }}
                    className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-[13px] font-semibold text-(--text-primary) transition hover:border-(--border-strong) hover:bg-(--surface-hover)"
                  >
                    <ExternalLink className="size-4" />
                    License
                  </a>
                </div>
              </div>
            </PageSection>
          </div>
        </>
      )}
    </div>
  );
}

function AboutItem({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Settings2;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-lg border bg-(--surface-inset) p-2.5">
      <div className="flex items-center gap-2.5">
        <div className="flex size-8 items-center justify-center rounded-lg border border-(--border-strong) bg-(--accent-surface) text-(--accent-text)">
          <Icon className="size-4" aria-hidden="true" />
        </div>
        <div>
          <div className="text-[11px] font-medium text-(--text-muted)">{label}</div>
          <div className="mt-0.5 text-sm font-semibold text-(--text-primary)">{value}</div>
        </div>
      </div>
    </div>
  );
}
