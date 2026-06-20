import { Capacitor, CapacitorHttp } from "@capacitor/core";
import type { Session } from "./types";

const apiBase = import.meta.env.VITE_API_BASE_URL ?? "/api";

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export function loadSession(): Session | null {
  const raw = localStorage.getItem("its-scan-session");
  if (!raw) {
    return null;
  }
  try {
    return JSON.parse(raw) as Session;
  } catch {
    localStorage.removeItem("its-scan-session");
    return null;
  }
}

export function saveSession(session: Session | null) {
  if (session) {
    localStorage.setItem("its-scan-session", JSON.stringify(session));
  } else {
    localStorage.removeItem("its-scan-session");
  }
}

function clearExpiredSession(status: number, message: string) {
  if (status !== 401 || !message.toLowerCase().includes("authorization token")) {
    return;
  }

  saveSession(null);
  window.dispatchEvent(new CustomEvent("its-session-expired"));
}

export async function apiFetch<T>(path: string, options: RequestInit = {}, session = loadSession()): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set("Content-Type", "application/json");
  if (session?.token) {
    headers.set("Authorization", `Bearer ${session.token}`);
    headers.set("x-its-auth", session.token);
  }

  if (Capacitor.isNativePlatform()) {
    const nativeResponse = await CapacitorHttp.request({
      url: `${apiBase}${path}`,
      method: options.method ?? "GET",
      headers: Object.fromEntries(headers.entries()),
      data: typeof options.body === "string" ? JSON.parse(options.body) : options.body,
      responseType: "json",
      connectTimeout: 30000,
      readTimeout: 60000
    });

    if (nativeResponse.status < 200 || nativeResponse.status >= 300) {
      const payload = typeof nativeResponse.data === "object" && nativeResponse.data !== null ? nativeResponse.data : {};
      const message = "error" in payload && typeof payload.error === "string" ? payload.error : "Request failed.";
      clearExpiredSession(nativeResponse.status, message);
      throw new ApiError(message, nativeResponse.status);
    }

    return nativeResponse.data as T;
  }

  const response = await fetch(`${apiBase}${path}`, {
    ...options,
    headers
  });

  if (!response.ok) {
    const payload = await response.json().catch(() => ({ error: response.statusText }));
    clearExpiredSession(response.status, payload.error ?? response.statusText);
    throw new ApiError(payload.error ?? "Request failed.", response.status);
  }

  return response.json() as Promise<T>;
}

export async function downloadCsv(path: string, fileName: string) {
  const session = loadSession();
  const headers = new Headers();
  if (session?.token) {
    headers.set("Authorization", `Bearer ${session.token}`);
    headers.set("x-its-auth", session.token);
  }

  const response = await fetch(`${apiBase}${path}`, { headers });
  if (!response.ok) {
    throw new Error("Export failed.");
  }

  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
