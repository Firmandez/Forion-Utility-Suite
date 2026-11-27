import { startTransition, useCallback, useEffect, useEffectEvent, useState } from "react";
import { notify } from "@/components/ui/Toast";
import { copyText } from "@/lib/clipboard";
import {
  checkHttpStatus,
  checkPort,
  dnsLookup,
  pingHost,
  scanSubnet,
  getWifiNetworks,
  getActiveWifiInterface,
} from "@/lib/tauri";
import { getCachedLocalIp, getCachedLocalIpSnapshot } from "@/services/system-cache";
import type { AppBootstrapState } from "@/types/app";
import type { NetworkToolkitState } from "./network-toolkit.types";
import { parsePortInput } from "./network-toolkit.utils";

export function useNetworkToolkit(bootstrap: AppBootstrapState) {
  const isDesktopRuntime = bootstrap.source === "rust";
  const [state, setState] = useState<NetworkToolkitState>(() => {
    const cachedIp = getCachedLocalIpSnapshot();
    return {
      localIp: cachedIp ? { status: "ready", data: cachedIp } : { status: "idle" },
      dnsDomain: "example.com",
      dns: { status: "idle" },
      pingHost: "example.com",
      ping: { status: "idle" },
      portHost: "example.com",
      portValue: "443",
      port: { status: "idle" },
      httpUrl: "https://example.com",
      http: { status: "idle" },
      subnet: { status: "idle" },
      wifiNetworks: { status: "idle" },
      activeWifi: { status: "idle" },
    };
  });

  const copyDiagnostic = useEffectEvent(async (label: string, content: string) => {
    if (!content.trim()) {
      notify.error("No result", `No ${label} result is available to copy yet.`);
      return;
    }

    try {
      await copyText(content);
      notify.success("Result copied", `${label} result copied to the clipboard.`);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Clipboard is not available.";
      notify.error("Copy failed", message);
    }
  });

  const loadLocalIp = useCallback(async (forceRefresh = false) => {
    if (!isDesktopRuntime) {
      return;
    }

    if (forceRefresh || !getCachedLocalIpSnapshot()) {
      startTransition(() => {
        setState((current) => ({
          ...current,
          localIp: { status: "loading" },
        }));
      });
    }

    try {
      const result = await getCachedLocalIp(forceRefresh);
      startTransition(() => {
        setState((current) => ({
          ...current,
          localIp: { status: "ready", data: result },
        }));
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to fetch local IP.";
      startTransition(() => {
        setState((current) => ({
          ...current,
          localIp: { status: "error", errorMessage: message },
        }));
      });
      notify.error("Failed to fetch local IP", message);
    }
  }, [isDesktopRuntime]);

  const runDnsLookup = useEffectEvent(async () => {
    const domain = state.dnsDomain.trim();

    if (!domain) {
      notify.error("Domain is required", "Enter a domain or host for DNS lookup.");
      return;
    }

    if (!isDesktopRuntime) {
      notify.error("Open the desktop app", "DNS lookup is available when Forion is opened as a desktop app.");
      return;
    }

    startTransition(() => {
      setState((current) => ({
        ...current,
        dns: { status: "loading" },
      }));
    });

    try {
      const result = await dnsLookup(domain);
      startTransition(() => {
        setState((current) => ({
          ...current,
          dns: { status: "ready", data: result },
        }));
      });
      notify.success("DNS lookup finished", `${result.addresses.length} addresses found for ${result.domain}.`);
    } catch (error) {
      const message = error instanceof Error ? error.message : "DNS lookup could not be processed.";
      startTransition(() => {
        setState((current) => ({
          ...current,
          dns: { status: "error", errorMessage: message },
        }));
      });
      notify.error("DNS lookup failed", message);
    }
  });

  const runPingHost = useEffectEvent(async () => {
    const host = state.pingHost.trim();

    if (!host) {
      notify.error("Host is required", "Enter a host or IP for ping.");
      return;
    }

    if (!isDesktopRuntime) {
      notify.error("Open the desktop app", "Ping is available when Forion is opened as a desktop app.");
      return;
    }

    startTransition(() => {
      setState((current) => ({
        ...current,
        ping: { status: "loading" },
      }));
    });

    try {
      const result = await pingHost(host);
      startTransition(() => {
        setState((current) => ({
          ...current,
          ping: { status: "ready", data: result },
        }));
      });
      notify.success("Ping finished", result.summary);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Ping could not be processed.";
      startTransition(() => {
        setState((current) => ({
          ...current,
          ping: { status: "error", errorMessage: message },
        }));
      });
      notify.error("Ping failed", message);
    }
  });

  const runPortCheck = useEffectEvent(async () => {
    const host = state.portHost.trim();
    const parsedPort = parsePortInput(state.portValue);

    if (!host) {
      notify.error("Host is required", "Enter a host for the port checker.");
      return;
    }

    if (!parsedPort) {
      notify.error("Invalid port", "Port must be a number from 1 to 65535.");
      return;
    }

    if (!isDesktopRuntime) {
      notify.error("Open the desktop app", "Port Checker is available when Forion is opened as a desktop app.");
      return;
    }

    startTransition(() => {
      setState((current) => ({
        ...current,
        port: { status: "loading" },
      }));
    });

    try {
      const result = await checkPort(host, parsedPort);
      startTransition(() => {
        setState((current) => ({
          ...current,
          port: { status: "ready", data: result },
        }));
      });
      notify.success("Port check finished", result.summary);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Port Checker could not be processed.";
      startTransition(() => {
        setState((current) => ({
          ...current,
          port: { status: "error", errorMessage: message },
        }));
      });
      notify.error("Port check failed", message);
    }
  });

  const runHttpStatusCheck = useEffectEvent(async () => {
    const url = state.httpUrl.trim();

    if (!url) {
      notify.error("URL is required", "Enter a URL for the HTTP status checker.");
      return;
    }

    if (!isDesktopRuntime) {
      notify.error("Open the desktop app", "HTTP Checker is available when Forion is opened as a desktop app.");
      return;
    }

    startTransition(() => {
      setState((current) => ({
        ...current,
        http: { status: "loading" },
      }));
    });

    try {
      const result = await checkHttpStatus(url);
      startTransition(() => {
        setState((current) => ({
          ...current,
          http: { status: "ready", data: result },
        }));
      });
      notify.success("HTTP status finished", result.summary);
    } catch (error) {
      const message = error instanceof Error ? error.message : "HTTP status checker could not be processed.";
      startTransition(() => {
        setState((current) => ({
          ...current,
          http: { status: "error", errorMessage: message },
        }));
      });
      notify.error("HTTP status failed", message);
    }
  });

  const runSubnetScan = useCallback(async () => {
    if (!isDesktopRuntime) {
      startTransition(() => {
        setState((current) => ({
          ...current,
          subnet: {
            status: "error",
            errorMessage: "Subnet scanning requires local ARP/socket access in the Forion desktop app.",
          },
        }));
      });
      return;
    }

    startTransition(() => {
      setState((current) => ({
        ...current,
        subnet: { status: "loading" },
      }));
    });

    try {
      const result = await scanSubnet();
      startTransition(() => {
        setState((current) => ({
          ...current,
          subnet: { status: "ready", data: result },
        }));
      });
      notify.success("Subnet scan completed", `Discovered ${result.devices.length} active devices on subnet ${result.subnet}.`);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to scan local subnet.";
      startTransition(() => {
        setState((current) => ({
          ...current,
          subnet: { status: "error", errorMessage: message },
        }));
      });
      notify.error("Subnet scan failed", message);
    }
  }, [isDesktopRuntime]);

  const loadWifiNetworks = useCallback(async () => {
    if (!isDesktopRuntime) {
      const message = "Wi-Fi scanning requires native adapter access in the Forion desktop app.";
      startTransition(() => {
        setState((current) => ({
          ...current,
          wifiNetworks: { status: "error", errorMessage: message },
          activeWifi: { status: "error", errorMessage: message },
        }));
      });
      return;
    }

    startTransition(() => {
      setState((current) => ({
        ...current,
        wifiNetworks: { status: "loading" },
        activeWifi: { status: "loading" },
      }));
    });

    try {
      const networks = await getWifiNetworks();
      const active = await getActiveWifiInterface();
      startTransition(() => {
        setState((current) => ({
          ...current,
          wifiNetworks: { status: "ready", data: networks },
          activeWifi: { status: "ready", data: active },
        }));
      });
      notify.success("Wi-Fi scan finished", `Discovered ${networks.length} networks near your device.`);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to retrieve Wi-Fi networks.";
      startTransition(() => {
        setState((current) => ({
          ...current,
          wifiNetworks: { status: "error", errorMessage: message },
          activeWifi: { status: "error", errorMessage: message },
        }));
      });
      notify.error("Wi-Fi scan failed", message);
    }
  }, [isDesktopRuntime]);

  const refreshActiveWifi = useCallback(async () => {
    if (!isDesktopRuntime) {
      return;
    }

    try {
      const active = await getActiveWifiInterface();
      startTransition(() => {
        setState((current) => ({
          ...current,
          activeWifi: { status: "ready", data: active },
        }));
      });
    } catch {
      // Silently fail to ensure background polling doesn't display intrusive errors
    }
  }, [isDesktopRuntime]);

  useEffect(() => {
    if (!isDesktopRuntime) {
      return;
    }

    void loadLocalIp(false);
  }, [isDesktopRuntime, loadLocalIp]);

  return {
    ...state,
    isDesktopRuntime,
    setDnsDomain: (value: string) =>
      setState((current) => ({
        ...current,
        dnsDomain: value,
      })),
    setPingHost: (value: string) =>
      setState((current) => ({
        ...current,
        pingHost: value,
      })),
    setPortHost: (value: string) =>
      setState((current) => ({
        ...current,
        portHost: value,
      })),
    setPortValue: (value: string) =>
      setState((current) => ({
        ...current,
        portValue: value,
      })),
    setHttpUrl: (value: string) =>
      setState((current) => ({
        ...current,
        httpUrl: value,
      })),
    copyDiagnostic: (label: string, content: string) => void copyDiagnostic(label, content),
    loadLocalIp,
    runDnsLookup: () => void runDnsLookup(),
    runPingHost: () => void runPingHost(),
    runPortCheck: () => void runPortCheck(),
    runHttpStatusCheck: () => void runHttpStatusCheck(),
    runSubnetScan,
    loadWifiNetworks,
    refreshActiveWifi,
  };
}
