import { getLocalIp, getSystemInfo } from "@/lib/tauri";
import type { LocalIpResponse, SystemInfoResponse } from "@/types/app";

let cachedSystemInfo: SystemInfoResponse | null = null;
let inFlightSystemInfo: Promise<SystemInfoResponse> | null = null;

let cachedLocalIp: LocalIpResponse | null = null;
let inFlightLocalIp: Promise<LocalIpResponse> | null = null;

export function getCachedSystemInfoSnapshot(): SystemInfoResponse | null {
  return cachedSystemInfo;
}

export function getCachedLocalIpSnapshot(): LocalIpResponse | null {
  return cachedLocalIp;
}

export async function getCachedSystemInfo(forceRefresh = false): Promise<SystemInfoResponse> {
  if (!forceRefresh && cachedSystemInfo) {
    return cachedSystemInfo;
  }
  if (!forceRefresh && inFlightSystemInfo) {
    return inFlightSystemInfo;
  }

  const request = getSystemInfo()
    .then((result) => {
      cachedSystemInfo = result;
      return result;
    })
    .finally(() => {
      if (inFlightSystemInfo === request) {
        inFlightSystemInfo = null;
      }
    });

  inFlightSystemInfo = request;
  return request;
}

export async function getCachedLocalIp(forceRefresh = false): Promise<LocalIpResponse> {
  if (!forceRefresh && cachedLocalIp) {
    return cachedLocalIp;
  }
  if (!forceRefresh && inFlightLocalIp) {
    return inFlightLocalIp;
  }

  const request = getLocalIp()
    .then((result) => {
      cachedLocalIp = result;
      return result;
    })
    .finally(() => {
      if (inFlightLocalIp === request) {
        inFlightLocalIp = null;
      }
    });

  inFlightLocalIp = request;
  return request;
}
