import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ClipboardCopy,
  Clock,
  Globe2,
  History,
  LocateFixed,
  Radar,
  RefreshCw,
  RotateCcw,
  Server,
  ShieldAlert,
  Trash2,
  Wifi,
  Cpu,
  Laptop,
  Radio,
  Router,
  Gauge,
  Lock,
  Copy,
  Signal,
  CheckCircle2,
  X,
  XCircle,
} from "lucide-react";
import { useOutletContext } from "react-router-dom";
import { EmptyState } from "@/components/common/EmptyState";
import { ErrorBanner } from "@/components/common/ErrorBanner";
import { PageSection } from "@/components/common/PageSection";
import { ResultCard } from "@/components/common/ResultCard";
import { Button } from "@/components/ui/Button";
import { CompactTabs, type CompactTabItem } from "@/components/ui/CompactTabs";
import { Input } from "@/components/ui/Input";
import { TextArea } from "@/components/ui/TextArea";
import { notify } from "@/components/ui/Toast";
import { copyText } from "@/lib/clipboard";
import type { AppBootstrapState, DiscoveredDevice, WifiNetwork } from "@/types/app";
import {
  formatDnsCopy,
  formatDnsRows,
  formatHistoryTimestamp,
  formatHttpCopy,
  formatHttpRows,
  formatLocalIpCopy,
  formatLocalIpRows,
  formatPingCopy,
  formatPingRows,
  formatPortCopy,
  formatPortRows,
  normalizePortInput,
} from "./network-toolkit.utils";
import { useNetworkToolkit } from "./useNetworkToolkit";

type NetworkTab = "diagnostics" | "subnet" | "wifi";

const networkTabs = [
  { id: "diagnostics", label: "Diagnostics", icon: Activity },
  { id: "subnet", label: "Subnet Scanner", icon: Radar },
  { id: "wifi", label: "Wi-Fi Analyzer", icon: Wifi },
] satisfies CompactTabItem<NetworkTab>[];

export function NetworkToolkitWorkspace() {
  const bootstrap = useOutletContext<AppBootstrapState>();
  const toolkit = useNetworkToolkit(bootstrap);
  const [activeTab, setActiveTab] = useState<NetworkTab>("diagnostics");

  const {
    localIp,
    dnsDomain,
    dns,
    pingHost,
    ping,
    portHost,
    portValue,
    port,
    httpUrl,
    http,
    subnet,
    wifiNetworks,
    activeWifi,
    history,
    isDesktopRuntime,
    setDnsDomain,
    setPingHost,
    setPortHost,
    setPortValue,
    setHttpUrl,
    copyDiagnostic,
    loadLocalIp,
    runDnsLookup,
    runPingHost,
    runPortCheck,
    runHttpStatusCheck,
    rerunHistoryEntry,
    copyHistorySummary,
    removeHistoryEntry,
    clearHistory,
    runSubnetScan,
    loadWifiNetworks,
    refreshActiveWifi,
  } = toolkit;

  const [signalHistory, setSignalHistory] = useState<number[]>([]);

  // Trigger scan automatically when switching tabs for a premium, instant feel
  useEffect(() => {
    if (activeTab === "subnet") {
      if (subnet.status === "idle") {
        void runSubnetScan();
      }
    } else if (activeTab === "wifi") {
      if (wifiNetworks.status === "idle") {
        void loadWifiNetworks();
      }
    }
  }, [activeTab, subnet.status, wifiNetworks.status, runSubnetScan, loadWifiNetworks]);

  // Poll connected Wi-Fi signal strength dynamically every 3 seconds for real-time history
  useEffect(() => {
    if (activeTab !== "wifi") {
      return;
    }

    const interval = setInterval(() => {
      if (document.visibilityState === "visible") {
        void refreshActiveWifi();
      }
    }, 3000);

    return () => clearInterval(interval);
  }, [activeTab, refreshActiveWifi]);

  // Track signal history (keep last 20 measurements for a 60-second window)
  useEffect(() => {
    if (activeWifi.data) {
      const sig = activeWifi.data.signal;
      setSignalHistory((prev) => {
        const next = [...prev, sig];
        if (next.length > 20) {
          next.shift();
        }
        return next;
      });
    } else if (activeWifi.status === "error" || activeWifi.status === "idle") {
      setSignalHistory([]);
    }
  }, [activeWifi.data?.signal, activeWifi.status]);

  const connectedBssid = activeWifi.data?.bssid?.toUpperCase();

  // Extract all active channels from nearby scanned BSSIDs, excluding our own connected access point's BSSID
  // so our own router's signal doesn't penalize the channel we are currently using.
  const allApChannels = useMemo(
    () =>
      wifiNetworks.data
        ? wifiNetworks.data.flatMap((net) =>
            net.bssids
              .filter((b) => !connectedBssid || b.bssid.toUpperCase() !== connectedBssid)
              .map((b) => ({
                channel: b.channel,
                signal: b.signal,
                band: b.frequency,
                ssid: net.ssid,
              })),
          )
        : [],
    [wifiNetworks.data, connectedBssid],
  );

  const activeBand = activeWifi.data
    ? (activeWifi.data.channel >= 36 ? "5 GHz" : "2.4 GHz")
    : "2.4 GHz";

  const ratings24GHz = useMemo(() => {
    const allChannels = Array.from({ length: 13 }, (_, i) => i + 1);
    return allChannels.map((chan) => {
      let score = 0;
      let apCount = 0;
      allApChannels.forEach((ap) => {
        if (ap.band === "2.4 GHz" || ap.channel < 36) {
          const diff = Math.abs(ap.channel - chan);
          if (diff < 5) {
            const factor = (5 - diff) / 5.0; // Overlapping weights: 1.0, 0.8, 0.6, 0.4, 0.2
            score += (ap.signal / 100.0) * factor;
            if (diff === 0) apCount++;
          }
        }
      });
      let rating: "Excellent" | "Good" | "Fair" | "Crowded" = "Excellent";
      if (score > 1.5) rating = "Crowded";
      else if (score > 0.8) rating = "Fair";
      else if (score > 0.2) rating = "Good";
      return { channel: chan, score, apCount, rating };
    });
  }, [allApChannels]);

  const ratings5GHz = useMemo(() => {
    const common5gChannels = [36, 40, 44, 48, 149, 153, 157, 161];
    return common5gChannels.map((chan) => {
      let score = 0;
      let apCount = 0;
      allApChannels.forEach((ap) => {
        if (ap.band === "5 GHz" || ap.channel >= 36) {
          if (ap.channel === chan) {
            score += ap.signal / 100.0;
            apCount++;
          }
        }
      });
      let rating: "Excellent" | "Good" | "Fair" | "Crowded" = "Excellent";
      if (score > 1.2) rating = "Crowded";
      else if (score > 0.6) rating = "Fair";
      else if (score > 0.1) rating = "Good";
      return { channel: chan, score, apCount, rating };
    });
  }, [allApChannels]);

  const currentChannelNum = activeWifi.data?.channel || 0;

  const currentChannelRatings = activeBand === "5 GHz" ? ratings5GHz : ratings24GHz;

  const recommendedChannelObj = useMemo(() => {
    const candidates =
      activeBand === "2.4 GHz"
        ? ratings24GHz.filter((r) => [1, 6, 11].includes(r.channel))
        : ratings5GHz;
    const fallbackChannel = activeBand === "2.4 GHz" ? 11 : 36;

    // Give the currently connected channel a small loyalty bias (0.15 points)
    // to prevent jittery/frequent recommendation updates due to minor signal fluctuations.
    const biasedRatings = candidates.map((r) => ({
      ...r,
      biasedScore: r.channel === currentChannelNum ? r.score - 0.15 : r.score,
    }));
    biasedRatings.sort((a, b) => a.biasedScore - b.biasedScore);
    const best = biasedRatings[0];
    return (
      candidates.find((r) => r.channel === best?.channel) || {
        channel: fallbackChannel,
        score: 0,
        apCount: 0,
        rating: "Excellent" as const,
      }
    );
  }, [activeBand, currentChannelNum, ratings24GHz, ratings5GHz]);

  const channelOccupancyList = useMemo(
    () =>
      activeBand === "2.4 GHz"
        ? ratings24GHz.filter((r) => [1, 6, 11].includes(r.channel))
        : ratings5GHz,
    [activeBand, ratings24GHz, ratings5GHz],
  );
  
  const currentChannelObj = currentChannelRatings.find((r) => r.channel === currentChannelNum);

  function getRatingStyle(rating: string) {
    switch (rating) {
      case "Excellent": return { backgroundColor: "var(--status-ok-bg)", borderColor: "var(--status-ok-border)", color: "var(--status-ok-text)" };
      case "Good": return { backgroundColor: "var(--status-info-bg)", borderColor: "var(--status-info-border)", color: "var(--status-info-text)" };
      case "Fair": return { backgroundColor: "var(--status-warn-bg)", borderColor: "var(--status-warn-border)", color: "var(--status-warn-text)" };
      case "Crowded": return { backgroundColor: "var(--status-danger-bg)", borderColor: "var(--status-danger-border)", color: "var(--status-danger-text)" };
      default: return { backgroundColor: "var(--surface-inset)", borderColor: "var(--border-subtle)", color: "var(--text-secondary)" };
    }
  }

  function getVendorStyle(vendor: string) {
    const v = vendor.toLowerCase();
    if (v === "self") {
      return { backgroundColor: "var(--status-ok-bg)", borderColor: "var(--status-ok-border)", color: "var(--status-ok-text)" };
    }
    if (v.includes("private")) {
      return { backgroundColor: "var(--status-warn-bg)", borderColor: "var(--status-warn-border)", color: "var(--status-warn-text)" };
    }
    if (v !== "unknown") {
      return { backgroundColor: "var(--status-info-bg)", borderColor: "var(--status-info-border)", color: "var(--status-info-text)" };
    }
    return { backgroundColor: "var(--surface-inset)", borderColor: "var(--border-subtle)", color: "var(--text-muted)" };
  }

  // Device card icon selector
  function getDeviceIcon(deviceType: string) {
    const t = deviceType.toLowerCase();
    if (t.includes("gateway") || t.includes("router")) return Router;
    if (t.includes("local pc") || t.includes("desktop")) return Laptop;
    return Cpu;
  }

  // Device type badge color
  function getTypeBadgeStyle(deviceType: string) {
    const t = deviceType.toLowerCase();
    if (t.includes("gateway")) return { backgroundColor: "var(--status-warn-bg)", borderColor: "var(--status-warn-border)", color: "var(--status-warn-text)" };
    if (t.includes("local pc")) return { backgroundColor: "var(--status-ok-bg)", borderColor: "var(--status-ok-border)", color: "var(--status-ok-text)" };
    return { backgroundColor: "var(--status-info-bg)", borderColor: "var(--status-info-border)", color: "var(--status-info-text)" };
  }

  // Wi-Fi signal strength color coding
  function getSignalBarColor(pct: number) {
    if (pct >= 80) return "bg-emerald-500";
    if (pct >= 55) return "bg-(--primary)";
    if (pct >= 35) return "bg-amber-500";
    return "bg-rose-500";
  }

  return (
    <div className="space-y-4">
      <CompactTabs items={networkTabs} value={activeTab} onChange={setActiveTab} />

      {/* ============================================================== */}
      {/* TAB 1: BASIC DIAGNOSTICS                                       */}
      {/* ============================================================== */}
      {activeTab === "diagnostics" && (
        <div className="space-y-4">
          <div className="grid items-start gap-4 xl:grid-cols-[1fr_1fr]">
            <PageSection
              title="Local IP"
              description="Local IP, subnet, gateway, DNS, and assignment mode."
              actions={
                <div className="flex gap-3">
                  <Button
                    variant="outline"
                    size="sm"
                    leadingIcon={ClipboardCopy}
                    onClick={() => copyDiagnostic("local IP", formatLocalIpCopy(localIp.data))}
                    disabled={!localIp.data}
                  >
                    Copy
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    leadingIcon={RefreshCw}
                    onClick={() => void loadLocalIp(true)}
                    loading={localIp.status === "loading"}
                    disabled={!isDesktopRuntime}
                  >
                    Refresh
                  </Button>
                </div>
              }
            >
              {localIp.errorMessage ? (
                <ErrorBanner title="Failed to fetch local IP" message={localIp.errorMessage} />
              ) : localIp.data ? (
                <ResultCard
                  title="Network Interface Summary"
                  rows={formatLocalIpRows(localIp.data)}
                />
              ) : (
                <EmptyState
                  icon={LocateFixed}
                  title={localIp.status === "loading" ? "Fetching local IP..." : "Local IP not available"}
                  description={
                    localIp.status === "loading"
                      ? "Forion is reading your device's local IP."
                      : "Open the Forion desktop app or click Refresh to try again."
                  }
                />
              )}
            </PageSection>

            <PageSection
              title="DNS Lookup"
              description="Look up A/AAAA records for a domain or host."
              actions={
                <Button
                  variant="outline"
                  size="sm"
                  leadingIcon={ClipboardCopy}
                  onClick={() => copyDiagnostic("DNS lookup", formatDnsCopy(dns.data))}
                  disabled={!dns.data}
                >
                  Copy
                </Button>
              }
            >
              <form
                className="space-y-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  runDnsLookup();
                }}
              >
                <Input
                  label="Domain or host"
                  hint="Example: example.com, openai.com, localhost, or an IP address."
                  value={dnsDomain}
                  onChange={(event) => setDnsDomain(event.target.value)}
                />
                <Button type="submit" leadingIcon={Globe2} loading={dns.status === "loading"} disabled={!isDesktopRuntime}>
                  Run DNS lookup
                </Button>

                {dns.errorMessage ? <ErrorBanner title="DNS lookup failed" message={dns.errorMessage} /> : null}

                {dns.data ? (
                  <ResultCard
                    title="DNS Results"
                    rows={formatDnsRows(dns.data)}
                    footer={
                      <div className="space-y-2">
                        {dns.data.addresses.map((address) => (
                          <div key={address} className="rounded-xl border bg-(--surface-inset) px-3 py-2.5 font-mono text-sm text-(--text-primary)">
                            {address}
                          </div>
                        ))}
                      </div>
                    }
                  />
                ) : dns.status === "loading" ? (
                  <EmptyState
                    icon={Radar}
                    title="Running DNS lookup..."
                    description="Resolving the domain address."
                  />
                ) : (
                  <EmptyState
                    icon={Globe2}
                    title="No DNS results yet"
                    description="Run a lookup to see resolved IP addresses."
                  />
                )}
              </form>
            </PageSection>
          </div>

          <div className="grid items-start gap-4 xl:grid-cols-[1fr_1fr]">
            <PageSection
              title="Ping Host"
              description="Check if a host or IP is reachable."
              actions={
                <Button
                  variant="outline"
                  size="sm"
                  leadingIcon={ClipboardCopy}
                  onClick={() => copyDiagnostic("ping", formatPingCopy(ping.data))}
                  disabled={!ping.data}
                >
                  Copy
                </Button>
              }
            >
              <form
                className="space-y-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  runPingHost();
                }}
              >
                <Input
                  label="Host"
                  hint="Example: example.com, 1.1.1.1, localhost."
                  value={pingHost}
                  onChange={(event) => setPingHost(event.target.value)}
                />
                <Button type="submit" leadingIcon={Activity} loading={ping.status === "loading"} disabled={!isDesktopRuntime}>
                  Run ping
                </Button>

                {ping.errorMessage ? <ErrorBanner title="Ping failed" message={ping.errorMessage} /> : null}

                {ping.data ? (
                  <div className="space-y-4">
                    <ResultCard title="Ping Summary" rows={formatPingRows(ping.data)} />
                    <TextArea
                      label="Ping output"
                      hint={ping.data.summary}
                      value={ping.data.output || "No additional details from the ping process."}
                      readOnly
                      className="min-h-[180px] font-mono text-[13px]"
                    />
                  </div>
                ) : ping.status === "loading" ? (
                  <EmptyState
                    icon={Activity}
                    title="Running ping..."
                    description="Checking target reachability."
                  />
                ) : (
                  <EmptyState
                    icon={Activity}
                    title="No ping results yet"
                    description="Run ping to check reachability."
                  />
                )}
              </form>
            </PageSection>

            <PageSection
              title="Port Checker"
              description="Check if a specific TCP port is accessible."
              actions={
                <Button
                  variant="outline"
                  size="sm"
                  leadingIcon={ClipboardCopy}
                  onClick={() => copyDiagnostic("port checker", formatPortCopy(port.data))}
                  disabled={!port.data}
                >
                  Copy
                </Button>
              }
            >
              <form
                className="space-y-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  runPortCheck();
                }}
              >
                <div className="grid gap-4 sm:grid-cols-[1fr_140px]">
                  <Input
                    label="Host"
                    hint="Example: example.com or localhost."
                    value={portHost}
                    onChange={(event) => setPortHost(event.target.value)}
                  />
                  <Input
                    label="Port"
                    hint="1-65535"
                    inputMode="numeric"
                    value={portValue}
                    onChange={(event) => setPortValue(normalizePortInput(event.target.value))}
                  />
                </div>
                <Button type="submit" leadingIcon={Server} loading={port.status === "loading"} disabled={!isDesktopRuntime}>
                  Check port
                </Button>

                {port.errorMessage ? <ErrorBanner title="Port check failed" message={port.errorMessage} /> : null}

                {port.data ? (
                  <ResultCard title="Port Check Result" rows={formatPortRows(port.data)} footer={<SummaryCard summary={port.data.summary} />} />
                ) : port.status === "loading" ? (
                  <EmptyState
                    icon={Server}
                    title="Checking port..."
                    description="Trying a TCP connection."
                  />
                ) : (
                  <EmptyState
                    icon={Server}
                    title="No port check results yet"
                    description="Run a check to see if the port is open."
                  />
                )}
              </form>
            </PageSection>
          </div>

          <PageSection
            title="HTTP Status Checker"
            description="Check the HTTP/HTTPS status of a URL."
            actions={
              <Button
                variant="outline"
                size="sm"
                leadingIcon={ClipboardCopy}
                onClick={() => copyDiagnostic("HTTP status", formatHttpCopy(http.data))}
                disabled={!http.data}
              >
                Copy
              </Button>
            }
          >
            <div className="grid items-start gap-4 xl:grid-cols-[0.9fr_1.1fr]">
              <form
                className="space-y-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  runHttpStatusCheck();
                }}
              >
                <Input
                  label="URL"
                  hint="Example: https://example.com or just example.com for auto-https."
                  value={httpUrl}
                  onChange={(event) => setHttpUrl(event.target.value)}
                />
                <Button type="submit" leadingIcon={ShieldAlert} loading={http.status === "loading"} disabled={!isDesktopRuntime}>
                  Check HTTP status
                </Button>

                {http.errorMessage ? <ErrorBanner title="HTTP status check failed" message={http.errorMessage} /> : null}
              </form>

              <div>
                {http.data ? (
                  <ResultCard title="HTTP Result" rows={formatHttpRows(http.data)} footer={<SummaryCard summary={http.data.summary} />} />
                ) : http.status === "loading" ? (
                  <EmptyState
                    icon={ShieldAlert}
                    title="Sending HTTP request..."
                    description="Reading target HTTP status."
                  />
                ) : (
                  <EmptyState
                    icon={ShieldAlert}
                    title="No HTTP results yet"
                    description="Run a check to see status, final URL, and summary."
                  />
                )}
              </div>
            </div>
          </PageSection>

          <PageSection
            title="Session History"
            description="Recent DNS, Ping, Port, and HTTP checks from this session (max 25)."
            actions={
              <Button
                variant="outline"
                size="sm"
                leadingIcon={Trash2}
                onClick={clearHistory}
                disabled={history.length === 0}
                className="min-h-11 lg:min-h-0"
              >
                Clear all
              </Button>
            }
          >
            {history.length === 0 ? (
              <EmptyState
                icon={History}
                title="No checks run in this session yet"
                description="Run DNS lookup, Ping, Port Check, or HTTP Status above to record entries here."
              />
            ) : (
              <div className="space-y-2">
                {history.map((entry) => {
                  const statusBadge =
                    entry.status === "success"
                      ? {
                          label: "Pass",
                          icon: CheckCircle2,
                          style: {
                            backgroundColor: "var(--status-ok-bg)",
                            borderColor: "var(--status-ok-border)",
                            color: "var(--status-ok-text)",
                          },
                        }
                      : entry.status === "warning"
                        ? {
                            label: "Warning",
                            icon: AlertTriangle,
                            style: {
                              backgroundColor: "var(--status-warn-bg)",
                              borderColor: "var(--status-warn-border)",
                              color: "var(--status-warn-text)",
                            },
                          }
                        : {
                            label: "Error",
                            icon: XCircle,
                            style: {
                              backgroundColor: "var(--status-danger-bg)",
                              borderColor: "var(--status-danger-border)",
                              color: "var(--status-danger-text)",
                            },
                          };
                  const StatusIcon = statusBadge.icon;

                  return (
                    <div
                      key={entry.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-(--surface-2) px-3 py-2.5"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded border border-(--border-strong) bg-(--surface-3) px-1.5 py-0.5 text-[10px] font-semibold uppercase text-(--text-primary)">
                            {entry.tool}
                          </span>
                          <span
                            style={statusBadge.style}
                            className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium"
                          >
                            <StatusIcon className="size-3" />
                            {statusBadge.label}
                          </span>
                          <span className="truncate font-mono text-xs font-semibold text-(--text-primary)">
                            {entry.target}
                          </span>
                          <span className="text-[11px] text-(--text-muted)">
                            {entry.paramsLabel}
                          </span>
                          <span className="inline-flex items-center gap-1 text-[11px] text-(--text-muted)">
                            <Clock className="size-3" />
                            {formatHistoryTimestamp(entry.timestamp)}
                          </span>
                        </div>
                        <div className="truncate text-xs text-(--text-secondary)">
                          {entry.summary}
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => rerunHistoryEntry(entry)}
                          disabled={!isDesktopRuntime}
                          aria-label={`Re-run ${entry.tool} check for ${entry.target}`}
                          className="inline-flex min-h-11 items-center gap-1 rounded-md border bg-(--surface-1) px-2.5 py-1 text-xs font-medium text-(--text-secondary) transition hover:border-(--border-strong) hover:text-(--text-primary) disabled:cursor-not-allowed disabled:opacity-50 lg:min-h-0"
                        >
                          <RotateCcw className="size-3.5" />
                          Re-run
                        </button>
                        <button
                          type="button"
                          onClick={() => copyHistorySummary(entry)}
                          aria-label={`Copy ${entry.tool} history summary`}
                          className="inline-flex min-h-11 items-center gap-1 rounded-md border bg-(--surface-1) px-2.5 py-1 text-xs font-medium text-(--text-secondary) transition hover:border-(--border-strong) hover:text-(--text-primary) lg:min-h-0"
                        >
                          <Copy className="size-3.5" />
                          Copy
                        </button>
                        <button
                          type="button"
                          onClick={() => removeHistoryEntry(entry.id)}
                          aria-label={`Remove ${entry.target} from history`}
                          className="inline-flex min-h-11 items-center justify-center rounded-md border bg-(--surface-1) px-2 py-1 text-xs text-(--text-secondary) transition hover:border-(--border-strong) hover:text-(--text-primary) lg:min-h-0"
                        >
                          <X className="size-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </PageSection>
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 2: NATIVE SUBNET SCANNER                                   */}
      {/* ============================================================== */}
      {activeTab === "subnet" && (
        <div className="space-y-4">
          <PageSection
            title="Subnet Scanner"
            description="Fast local subnet discovery with MAC, vendor, and hostname details."
            actions={
              <div className="flex gap-3">
                <Button
                  variant="primary"
                  size="sm"
                  leadingIcon={Radar}
                  onClick={runSubnetScan}
                  loading={subnet.status === "loading"}
                  disabled={!isDesktopRuntime}
                >
                  {subnet.data ? "Rescan Subnet" : "Scan Subnet"}
                </Button>
              </div>
            }
          >
            {subnet.status === "loading" ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-(--border-subtle) bg-(--surface-inset) py-8">
                <div className="relative mb-3 flex h-16 w-16 items-center justify-center rounded-full border border-(--border-strong) bg-(--accent-surface)">
                  <Radar className="h-7 w-7 animate-spin text-(--accent-text)" />
                </div>
                <div className="text-sm font-semibold text-(--text-primary)">Sweeping local subnet...</div>
                <div className="mt-1 max-w-sm text-center text-xs text-(--text-muted)">Scanning devices and ARP cache.</div>
              </div>
            ) : subnet.errorMessage ? (
              <ErrorBanner title="Subnet scan unavailable" message={subnet.errorMessage} />
            ) : subnet.data ? (
              <div className="space-y-4">
                {/* Summary Banner */}
                <div
                  className="flex flex-wrap items-center justify-between gap-4 rounded-xl border p-3"
                  style={{
                    backgroundColor: "var(--status-ok-bg)",
                    borderColor: "var(--status-ok-border)",
                  }}
                >
                  <div className="flex items-center gap-3">
                    <CheckCircle2 className="h-5 w-5 shrink-0" style={{ color: "var(--status-ok-text)" }} />
                    <div>
                      <div className="text-sm font-semibold text-(--text-primary)">Scan Complete</div>
                      <div className="mt-0.5 text-xs text-(--text-secondary)">
                        Discovered <span className="font-bold text-(--text-primary)">{subnet.data.devices.length} active devices</span> on subnet{" "}
                        <span className="rounded bg-(--surface-inset) px-1.5 py-0.5 font-mono text-(--text-primary)">{subnet.data.subnet}</span>.
                      </div>
                    </div>
                  </div>
                  <div className="text-xs font-medium text-(--text-secondary)">
                    Your IP: <span className="font-mono font-semibold text-(--accent-text)">{subnet.data.localIp}</span>
                  </div>
                </div>

                {/* Devices Grid */}
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {subnet.data.devices.map((device: DiscoveredDevice) => {
                    const DeviceIcon = getDeviceIcon(device.deviceType);
                    return (
                      <div
                        key={device.ip}
                        className="surface-panel-alt flex flex-col justify-between gap-3 p-3 transition hover:border-(--border-strong)"
                      >
                        <div className="space-y-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2.5">
                              <div className="rounded-lg border border-(--border-subtle) bg-(--surface-inset) p-2 text-(--accent-text)">
                                <DeviceIcon className="h-4 w-4" aria-hidden="true" />
                              </div>
                              <div>
                                <div className="font-mono text-sm font-bold tabular-nums text-(--text-primary)">
                                  {device.ip}
                                </div>
                                <div className="max-w-[130px] truncate text-xs text-(--text-muted)" title={device.hostname}>
                                  {device.hostname !== "Unknown" ? device.hostname : "No hostname"}
                                </div>
                              </div>
                            </div>
                            <span
                              style={getTypeBadgeStyle(device.deviceType)}
                              className="rounded-md border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider"
                            >
                              {device.deviceType}
                            </span>
                          </div>

                          <div className="flex items-center justify-between border-t border-(--border-subtle) pt-2.5 text-xs">
                            <span className="text-(--text-muted)">MAC Address:</span>
                            <div className="flex items-center gap-1.5 font-mono text-(--text-secondary)">
                              <span>{device.mac}</span>
                              {device.mac !== "Local Loopback" && (
                                <button
                                  type="button"
                                  aria-label={`Copy MAC address ${device.mac}`}
                                  onClick={async () => {
                                    try {
                                      await copyText(device.mac);
                                      notify.success("MAC Copied", `Copied ${device.mac} to clipboard.`);
                                    } catch {
                                      notify.error("Copy failed", "Clipboard is not available.");
                                    }
                                  }}
                                  className="cursor-pointer rounded p-1 transition hover:bg-(--surface-hover) hover:text-(--accent-text)"
                                  title="Copy MAC Address"
                                >
                                  <Copy className="h-3 w-3" aria-hidden="true" />
                                </button>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center justify-between border-t border-(--border-subtle) pt-2.5">
                          <span className="text-xs text-(--text-muted)">Hardware Vendor:</span>
                          <span
                            style={getVendorStyle(device.vendor)}
                            className="rounded-full border px-2.5 py-0.5 text-xs font-semibold"
                          >
                            {device.vendor}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <EmptyState
                icon={Radar}
                title="Subnet Scanner Ready"
                description="Scan to query active devices on your local network."
              />
            )}
          </PageSection>
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 3: WI-FI ANALYZER                                          */}
      {/* ============================================================== */}
      {activeTab === "wifi" && (
        <div className="space-y-4">
          <PageSection
            title="Active Interface"
            description="Connected Wi-Fi status, adapter details, and signal speed."
            actions={
              <Button
                variant="primary"
                size="sm"
                leadingIcon={RefreshCw}
                onClick={loadWifiNetworks}
                loading={wifiNetworks.status === "loading"}
                disabled={!isDesktopRuntime}
              >
                Scan & Refresh
              </Button>
            }
          >
            {activeWifi.errorMessage ? (
              <ErrorBanner title="Wi-Fi scan unavailable" message={activeWifi.errorMessage} />
            ) : activeWifi.data ? (
              <div className="space-y-4">
                <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                  {/* Connection Status Card */}
                  <div className="surface-panel-alt p-3.5">
                    <div className="mb-3 flex items-center gap-3">
                      <div
                        className="rounded-lg border p-2"
                        style={{
                          backgroundColor: "var(--status-ok-bg)",
                          borderColor: "var(--status-ok-border)",
                          color: "var(--status-ok-text)",
                        }}
                      >
                        <Wifi className="h-4 w-4" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-(--text-muted)">Connected SSID</div>
                        <div className="mt-0.5 truncate text-base font-bold text-(--text-primary)">{activeWifi.data.ssid}</div>
                      </div>
                    </div>
                    <div className="space-y-2 border-t border-(--border-subtle) pt-3 text-xs">
                      <div className="flex justify-between">
                        <span className="text-(--text-muted)">State:</span>
                        <span className="font-semibold capitalize" style={{ color: "var(--status-ok-text)" }}>
                          {activeWifi.data.state}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-(--text-muted)">Access Point (BSSID):</span>
                        <span className="font-mono text-(--text-secondary)">{activeWifi.data.bssid}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-(--text-muted)">Hardware Vendor:</span>
                        <span
                          style={getVendorStyle(activeWifi.data.vendor)}
                          className="rounded border px-2 py-0.5 text-[10px] font-semibold"
                        >
                          {activeWifi.data.vendor}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-(--text-muted)">Security:</span>
                        <span className="flex items-center gap-1 font-medium text-(--text-secondary)">
                          <Lock className="h-3 w-3" style={{ color: "var(--status-ok-text)" }} aria-hidden="true" />
                          Encrypted CCMP
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Adapter & Channels Card */}
                  <div className="surface-panel-alt p-3.5">
                    <div className="mb-3 flex items-center gap-3">
                      <div className="rounded-lg border border-(--border-strong) bg-(--accent-surface) p-2 text-(--accent-text)">
                        <Radio className="h-4 w-4" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-(--text-muted)">Adapter & Band</div>
                        <div className="mt-0.5 max-w-[200px] truncate text-base font-bold text-(--text-primary)" title={activeWifi.data.description}>
                          {activeWifi.data.description}
                        </div>
                      </div>
                    </div>
                    <div className="space-y-2 border-t border-(--border-subtle) pt-3 text-xs">
                      <div className="flex justify-between">
                        <span className="text-(--text-muted)">Interface Name:</span>
                        <span className="font-medium text-(--text-secondary)">{activeWifi.data.name}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-(--text-muted)">Operating Channel:</span>
                        <span className="font-mono font-bold text-(--accent-text)">Channel {activeWifi.data.channel}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-(--text-muted)">Frequency Band:</span>
                        <span className="font-medium text-(--text-secondary)">
                          {activeWifi.data.channel === 0
                            ? "Unknown"
                            : activeWifi.data.channel >= 36
                              ? "5 GHz (High Band)"
                              : "2.4 GHz (Low Band)"}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Speed & Signal Card */}
                  <div className="surface-panel-alt p-3.5">
                    <div className="mb-3 flex items-center gap-3">
                      <div
                        className="rounded-lg border p-2"
                        style={{
                          backgroundColor: "var(--status-info-bg)",
                          borderColor: "var(--status-info-border)",
                          color: "var(--status-info-text)",
                        }}
                      >
                        <Gauge className="h-4 w-4" aria-hidden="true" />
                      </div>
                      <div>
                        <div className="text-xs font-semibold text-(--text-muted)">Signal & Speeds</div>
                        <div className="mt-0.5 flex items-center gap-2 text-base font-bold text-(--text-primary)">
                          <span className="font-mono tabular-nums">{activeWifi.data.signal}% Strength</span>
                          <div className={`h-2.5 w-2.5 rounded-full ${getSignalBarColor(activeWifi.data.signal)}`} />
                        </div>
                      </div>
                    </div>
                    <div className="space-y-2 border-t border-(--border-subtle) pt-3 text-xs">
                      <div className="flex justify-between">
                        <span className="text-(--text-muted)">Receive Rate (Rx):</span>
                        <span className="font-mono font-bold tabular-nums text-(--text-primary)">{activeWifi.data.receiveRate} Mbps</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-(--text-muted)">Transmit Rate (Tx):</span>
                        <span className="font-mono font-bold tabular-nums text-(--text-primary)">{activeWifi.data.transmitRate} Mbps</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-(--text-muted)">Adapter MAC:</span>
                        <span className="font-mono text-(--text-secondary)">{activeWifi.data.mac}</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Real-time Signal Strength History Chart Card */}
                <div className="surface-panel-alt p-3.5">
                  <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-(--text-primary)">
                    <Signal className="h-4 w-4 text-(--accent-text)" aria-hidden="true" />
                    Real-time Connected Signal Strength History (Last 60s)
                  </div>

                  <div className="relative flex h-40 w-full flex-col justify-between overflow-hidden rounded-xl border border-(--border-subtle) bg-(--surface-inset) p-3">
                    <svg className="absolute inset-0 h-full w-full" viewBox="0 0 500 100" preserveAspectRatio="none">
                      <defs>
                        <linearGradient id="signal-gradient" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.32" />
                          <stop offset="100%" stopColor="var(--primary)" stopOpacity="0.0" />
                        </linearGradient>
                      </defs>

                      <line x1="0" y1="10" x2="500" y2="10" stroke="var(--border-subtle)" strokeDasharray="3,3" />
                      <line x1="0" y1="36" x2="500" y2="36" stroke="var(--border-subtle)" strokeDasharray="3,3" />
                      <line x1="0" y1="63" x2="500" y2="63" stroke="var(--border-subtle)" strokeDasharray="3,3" />
                      <line x1="0" y1="90" x2="500" y2="90" stroke="var(--border-subtle)" strokeDasharray="3,3" />

                      {signalHistory.length >= 2 ? (
                        <>
                          <path
                            d={`M 0 90 L ${signalHistory.map((sig, idx) => {
                              const x = (idx / (signalHistory.length - 1)) * 500;
                              const y = 90 - (sig / 100) * 80;
                              return `${x} ${y}`;
                            }).join(" L ")} L 500 90 Z`}
                            fill="url(#signal-gradient)"
                          />

                          <path
                            d={`M ${signalHistory.map((sig, idx) => {
                              const x = (idx / (signalHistory.length - 1)) * 500;
                              const y = 90 - (sig / 100) * 80;
                              return `${x} ${y}`;
                            }).join(" L ")}`}
                            fill="none"
                            stroke="var(--primary)"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </>
                      ) : null}
                    </svg>

                    <div className="absolute right-3.5 top-2.5 select-none font-mono text-[10px] text-(--text-muted)">
                      100% Excellent
                    </div>
                    <div className="absolute right-3.5 top-[52px] select-none font-mono text-[10px] text-(--text-muted)">
                      50% Fair
                    </div>
                    <div className="absolute bottom-2.5 right-3.5 select-none font-mono text-[10px] text-(--text-muted)">
                      0% Dead Zone
                    </div>

                    {activeWifi.data && (
                      <div className="absolute left-3.5 top-3.5 z-10 flex items-center gap-3 rounded-lg border border-(--border-subtle) bg-(--surface-1) px-3 py-1.5 text-xs">
                        <span className="text-(--text-muted)">Current:</span>
                        <span className="font-mono font-bold tabular-nums text-(--accent-text)">{activeWifi.data.signal}%</span>
                        <div className="h-3 w-px bg-(--border-subtle)" />
                        <span className="text-(--text-muted)">Status:</span>
                        <span
                          style={getRatingStyle(
                            activeWifi.data.signal >= 80
                              ? "Excellent"
                              : activeWifi.data.signal >= 55
                                ? "Good"
                                : activeWifi.data.signal >= 35
                                  ? "Fair"
                                  : "Crowded",
                          )}
                          className="rounded-md border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider"
                        >
                          {activeWifi.data.signal >= 80 ? "Excellent" :
                           activeWifi.data.signal >= 55 ? "Good" :
                           activeWifi.data.signal >= 35 ? "Fair" : "Poor"}
                        </span>
                      </div>
                    )}

                    {signalHistory.length < 2 && (
                      <div className="absolute inset-0 z-20 flex items-center justify-center rounded-xl bg-(--surface-1)/85">
                        <span className="flex items-center gap-2 text-xs text-(--text-secondary)">
                          <RefreshCw className="h-3.5 w-3.5 animate-spin text-(--accent-text)" />
                          Gathering signal history telemetry...
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="mt-2 flex justify-between text-[11px] text-(--text-muted)">
                    <span>60s ago</span>
                    <span>30s ago</span>
                    <span>Just now (3s updates)</span>
                  </div>
                </div>
              </div>
            ) : activeWifi.status === "loading" ? (
              <div className="flex items-center justify-center rounded-xl border bg-(--surface-inset) p-5">
                <div className="flex items-center gap-2 text-sm text-(--text-muted)">
                  <RefreshCw className="h-4 w-4 animate-spin text-(--accent-text)" />
                  Reading active adapter details...
                </div>
              </div>
            ) : (
              <div
                className="rounded-xl border p-4 text-xs"
                style={{
                  backgroundColor: "var(--status-warn-bg)",
                  borderColor: "var(--status-warn-border)",
                  color: "var(--status-warn-text)",
                }}
              >
                No active Wi-Fi connection detected. Connect to a network and scan again.
              </div>
            )}
          </PageSection>

          {/* Channel Optimizer Card */}
          {wifiNetworks.data && wifiNetworks.data.length > 0 && activeWifi.data && (
            <PageSection
              title="Channel Optimizer"
              description="Find the quietest stable router channel from nearby AP overlap."
            >
              <div className="grid gap-4 lg:grid-cols-2">
                {/* Left Card: Recommendation */}
                <div className="surface-panel-alt border-(--border-strong) p-3.5">
                  <div className="mb-3 flex items-center gap-3">
                    <div className="rounded-lg border border-(--border-strong) bg-(--accent-surface) p-2 text-(--accent-text)">
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div>
                      <div className="text-xs font-semibold text-(--text-muted)">Optimization Advisory</div>
                      <h3 className="mt-0.5 text-base font-bold text-(--text-primary)">Quiet Channel Recommendation</h3>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div className="rounded-xl border border-(--border-subtle) bg-(--surface-inset) p-3">
                      <div className="text-xs font-medium text-(--text-muted)">RECOMMENDED FOR YOUR {activeBand.toUpperCase()} NETWORK</div>
                      <div className="mt-2 flex items-baseline gap-3">
                        <span className="font-mono text-2xl font-extrabold text-(--accent-text)">Channel {recommendedChannelObj.channel}</span>
                        <span
                          style={getRatingStyle(recommendedChannelObj.rating)}
                          className="rounded-full border px-2.5 py-0.5 text-xs font-semibold"
                        >
                          Rating: {recommendedChannelObj.rating}
                        </span>
                      </div>
                      <div className="mt-2 text-xs text-(--text-secondary)">
                        {recommendedChannelObj.apCount} active APs directly on this channel. Lowest calculated interference score ({recommendedChannelObj.score.toFixed(2)}).
                      </div>
                    </div>

                    <div className="space-y-2 border-t border-(--border-subtle) pt-4 text-xs">
                      <div className="flex justify-between">
                        <span className="text-(--text-muted)">Current Connected Channel:</span>
                        <span className="font-mono font-bold text-(--text-primary)">Channel {currentChannelNum}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-(--text-muted)">Current Channel Rating:</span>
                        <span
                          style={getRatingStyle(currentChannelObj?.rating || "Excellent")}
                          className="rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider"
                        >
                          {currentChannelObj?.rating || "Excellent"}
                        </span>
                      </div>

                      {currentChannelNum === recommendedChannelObj.channel ? (
                        <div
                          className="mt-3 flex items-center gap-1.5 rounded-xl border p-2.5 text-xs font-semibold"
                          style={{
                            backgroundColor: "var(--status-ok-bg)",
                            borderColor: "var(--status-ok-border)",
                            color: "var(--status-ok-text)",
                          }}
                        >
                          <CheckCircle2 className="h-4 w-4 shrink-0" />
                          Excellent! You are already connected to the best available channel in this band.
                        </div>
                      ) : (
                        <div
                          className="mt-3 flex items-start gap-1.5 rounded-xl border p-2.5 text-xs font-medium"
                          style={{
                            backgroundColor: "var(--status-warn-bg)",
                            borderColor: "var(--status-warn-border)",
                            color: "var(--status-warn-text)",
                          }}
                        >
                          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                          <span>
                            Current Channel {currentChannelNum} is crowded/sub-optimal. Consider changing your router&apos;s wireless settings to{" "}
                            <strong>Channel {recommendedChannelObj.channel}</strong> for better speeds and stability.
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Right Card: Channel Grid Map */}
                <div className="surface-panel-alt p-3.5">
                  <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-(--text-primary)">
                    <Signal className="h-4 w-4 text-(--accent-text)" aria-hidden="true" />
                    Channel Occupancy Rating List ({activeBand})
                  </div>

                  <div className="grid max-h-[300px] gap-2.5 overflow-y-auto pr-1">
                    {channelOccupancyList.map((item) => (
                      <div key={item.channel} className="flex items-center justify-between rounded-xl border border-(--border-subtle) bg-(--surface-inset) p-3">
                        <div className="flex items-center gap-3">
                          <div className="flex size-8 items-center justify-center rounded-lg border border-(--border-subtle) bg-(--surface-1) font-mono text-sm font-bold text-(--accent-text)">
                            {item.channel}
                          </div>
                          <div>
                            <div className="text-xs font-bold text-(--text-primary)">Channel {item.channel}</div>
                            <div className="mt-0.5 text-[11px] text-(--text-muted)">
                              {item.apCount} direct APs · Overlap score: {item.score.toFixed(2)}
                            </div>
                          </div>
                        </div>
                        <span
                          style={getRatingStyle(item.rating)}
                          className="rounded-full border px-2.5 py-0.5 text-xs font-semibold"
                        >
                          {item.rating}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </PageSection>
          )}

          {/* Nearby Networks Sweeper */}
          <PageSection
            title="Nearby Wi-Fi Networks"
            description="Nearby channel, signal, encryption, and AP band details."
          >
            {wifiNetworks.errorMessage ? (
              <ErrorBanner title="Wi-Fi Sweep Failed" message={wifiNetworks.errorMessage} />
            ) : wifiNetworks.data && wifiNetworks.data.length > 0 ? (
              <div className="space-y-4">
                {/* Visualizer Chart */}
                <div className="surface-panel-alt p-3.5">
                  <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-(--text-primary)">
                    <Signal className="h-4 w-4 text-(--accent-text)" aria-hidden="true" />
                    Signal Strength Comparison Map
                  </div>
                  <div className="space-y-3.5">
                    {wifiNetworks.data.map((net: WifiNetwork, index: number) => (
                      <div key={`${net.ssid}-${net.bssids[0]?.bssid ?? index}`} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="flex items-center gap-2 font-semibold text-(--text-primary)">
                            {net.ssid}
                            {net.authentication.toLowerCase().includes("open") ? (
                              <span
                                style={{ backgroundColor: "var(--status-ok-bg)", borderColor: "var(--status-ok-border)", color: "var(--status-ok-text)" }}
                                className="rounded border px-1.5 py-0.5 font-mono text-[10px] font-medium"
                              >
                                OPEN
                              </span>
                            ) : (
                              <span
                                style={{ backgroundColor: "var(--status-info-bg)", borderColor: "var(--status-info-border)", color: "var(--status-info-text)" }}
                                className="flex items-center gap-0.5 rounded border px-1.5 py-0.5 font-mono text-[10px] font-medium"
                              >
                                <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                                WPA SECURE
                              </span>
                            )}
                          </span>
                          <span className="font-mono font-semibold tabular-nums text-(--text-primary)">
                            {net.signal}%
                          </span>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded-full border border-(--border-subtle) bg-(--surface-inset)">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${getSignalBarColor(net.signal)}`}
                            style={{ width: `${net.signal}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Networks Detail List */}
                <div className="grid gap-3 sm:grid-cols-2">
                  {wifiNetworks.data.map((net: WifiNetwork, index: number) => (
                    <div key={`${net.ssid}-${net.bssids[0]?.bssid ?? index}`} className="surface-panel-alt flex flex-col justify-between gap-3 p-3">
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="max-w-[190px] truncate text-sm font-bold leading-tight text-(--text-primary)">
                              {net.ssid}
                            </div>
                            <div className="mt-0.5 text-xs text-(--text-muted)">
                              {net.authentication} · {net.encryption}
                            </div>
                          </div>
                          <span
                            style={{ backgroundColor: "var(--status-info-bg)", borderColor: "var(--status-info-border)", color: "var(--status-info-text)" }}
                            className="rounded-full border px-2.5 py-0.5 text-xs font-semibold"
                          >
                            {net.band}
                          </span>
                        </div>

                        <div className="mt-3 space-y-2 border-t border-(--border-subtle) pt-3 text-xs">
                          {net.bssids.map((bssid) => (
                            <div key={bssid.bssid} className="flex flex-col gap-2.5 rounded-xl border border-(--border-subtle) bg-(--surface-inset) p-3">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono font-medium text-(--text-secondary)" title="BSSID MAC">
                                  {bssid.bssid}
                                </span>
                                <span
                                  style={getVendorStyle(bssid.vendor)}
                                  className="rounded border px-2 py-0.5 text-[10px] font-semibold"
                                >
                                  {bssid.vendor}
                                </span>
                              </div>
                              <div className="flex items-center justify-between border-t border-(--border-subtle) pt-2 text-[11px] text-(--text-muted)">
                                <span>Signal: <span className="font-mono font-bold text-(--text-primary)">{bssid.signal}%</span></span>
                                <span>Band: <span className="font-medium text-(--text-secondary)">{bssid.frequency}</span></span>
                                <span>Channel: <span className="font-mono font-bold text-(--accent-text)">{bssid.channel}</span></span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : wifiNetworks.status === "loading" ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-(--border-subtle) bg-(--surface-inset) py-8">
                <RefreshCw className="mb-2 h-5 w-5 animate-spin text-(--accent-text)" />
                <div className="text-sm font-semibold text-(--text-primary)">Scanning wireless environment...</div>
                <div className="mt-1 text-xs text-(--text-muted)">Listening to beacons and channels.</div>
              </div>
            ) : (
              <EmptyState
                icon={Wifi}
                title="Wi-Fi Scanner Ready"
                description="Scan to map nearby wireless networks."
              />
            )}
          </PageSection>
        </div>
      )}
    </div>
  );
}

function SummaryCard({ summary }: { summary: string }) {
  return (
    <div className="rounded-xl border bg-(--surface-inset) p-3 text-sm leading-5 text-(--text-secondary)">
      {summary}
    </div>
  );
}
