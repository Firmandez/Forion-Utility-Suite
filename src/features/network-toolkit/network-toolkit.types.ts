import type {
  ActiveWifiInterface,
  DnsLookupResponse,
  HttpStatusResponse,
  LocalIpResponse,
  PingHostResponse,
  PortCheckResponse,
  SubnetScanResponse,
  WifiNetwork,
} from "@/types/app";

export type NetworkQueryStatus = "idle" | "loading" | "ready" | "error";
export type NetworkDiagnosticTool = "dns" | "ping" | "port" | "http";

export const MAX_NETWORK_HISTORY = 25;

export interface NetworkQueryState<T> {
  status: NetworkQueryStatus;
  data?: T;
  errorMessage?: string;
}

export interface NetworkHistoryPayloadSnapshot {
  dnsDomain?: string;
  pingHost?: string;
  portHost?: string;
  portValue?: string;
  httpUrl?: string;
}

export interface NetworkHistoryEntry {
  id: string;
  tool: NetworkDiagnosticTool;
  target: string;
  paramsLabel: string;
  status: "success" | "warning" | "error";
  summary: string;
  timestamp: string;
  payloadSnapshot: NetworkHistoryPayloadSnapshot;
}

export interface NetworkToolkitState {
  localIp: NetworkQueryState<LocalIpResponse>;
  dnsDomain: string;
  dns: NetworkQueryState<DnsLookupResponse>;
  pingHost: string;
  ping: NetworkQueryState<PingHostResponse>;
  portHost: string;
  portValue: string;
  port: NetworkQueryState<PortCheckResponse>;
  httpUrl: string;
  http: NetworkQueryState<HttpStatusResponse>;
  subnet: NetworkQueryState<SubnetScanResponse>;
  wifiNetworks: NetworkQueryState<WifiNetwork[]>;
  activeWifi: NetworkQueryState<ActiveWifiInterface | null>;
  history: NetworkHistoryEntry[];
}
