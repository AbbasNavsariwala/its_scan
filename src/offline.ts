import { ApiError, apiFetch } from "./api";

export type DirectoryRecord = {
  itsnumber: string;
  full_name: string | null;
};

export type PendingSubmission = {
  clientRequestId: string;
  waazValue: string;
  itsnumber: string;
  submittedName: string;
  queuedAt: string;
};

const directoryKey = "its-scan-directory";
const directoryMetaKey = "its-scan-directory-meta";
const pendingKey = "its-scan-pending-submissions";

export function getCachedDirectory(): DirectoryRecord[] {
  const raw = localStorage.getItem(directoryKey);
  if (!raw) return [];
  try {
    return JSON.parse(raw) as DirectoryRecord[];
  } catch {
    localStorage.removeItem(directoryKey);
    return [];
  }
}

export function getDirectoryMeta() {
  const raw = localStorage.getItem(directoryMetaKey);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as { generatedAt: string; cachedAt: string; count: number };
  } catch {
    localStorage.removeItem(directoryMetaKey);
    return null;
  }
}

export async function refreshDirectory() {
  const payload = await apiFetch<{ records: DirectoryRecord[]; generatedAt: string }>("/team/directory");
  localStorage.setItem(directoryKey, JSON.stringify(payload.records));
  localStorage.setItem(
    directoryMetaKey,
    JSON.stringify({
      generatedAt: payload.generatedAt,
      cachedAt: new Date().toISOString(),
      count: payload.records.length
    })
  );
  return payload.records;
}

export function searchDirectory(prefix: string, limit = 10) {
  if (prefix.length < 2) return [];
  return getCachedDirectory()
    .filter((record) => record.itsnumber.startsWith(prefix))
    .slice(0, limit);
}

export function cacheNamedSubmission(itsnumber: string, submittedName: string) {
  const normalizedIts = itsnumber.replace(/\D/g, "").slice(0, 8);
  const normalizedName = submittedName.trim().replace(/\s+/g, " ");
  const hasFirstAndLastName = normalizedName.split(" ").filter(Boolean).length >= 2;
  if (!/^\d{8}$/.test(normalizedIts) || !hasFirstAndLastName || normalizedName.toLowerCase() === "mehman") {
    return;
  }

  const records = getCachedDirectory();
  const existing = records.find((record) => record.itsnumber === normalizedIts);
  if (existing?.full_name) {
    return;
  }

  const updated = existing
    ? records.map((record) => record.itsnumber === normalizedIts ? { ...record, full_name: normalizedName } : record)
    : [...records, { itsnumber: normalizedIts, full_name: normalizedName }];
  localStorage.setItem(directoryKey, JSON.stringify(updated.sort((a, b) => a.itsnumber.localeCompare(b.itsnumber))));
}

export function getPendingSubmissions(): PendingSubmission[] {
  const raw = localStorage.getItem(pendingKey);
  if (!raw) return [];
  try {
    return JSON.parse(raw) as PendingSubmission[];
  } catch {
    localStorage.removeItem(pendingKey);
    return [];
  }
}

export function savePendingSubmissions(submissions: PendingSubmission[]) {
  localStorage.setItem(pendingKey, JSON.stringify(submissions));
}

export function queueSubmission(submission: PendingSubmission) {
  const pending = getPendingSubmissions();
  if (!pending.some((item) => item.clientRequestId === submission.clientRequestId)) {
    savePendingSubmissions([...pending, submission]);
  }
}

export async function syncPendingSubmissions() {
  const pending = getPendingSubmissions();
  const remaining: PendingSubmission[] = [];
  let synced = 0;

  for (const submission of pending) {
    try {
      await apiFetch("/team/submit", {
        method: "POST",
        body: JSON.stringify(submission)
      });
      synced += 1;
    } catch (error) {
      const message = (error as Error).message.toLowerCase();
      if ((error instanceof ApiError && error.status === 409) || message.includes("duplicate") || message.includes("unique")) {
        synced += 1;
      } else {
        remaining.push(submission);
      }
    }
  }

  savePendingSubmissions(remaining);
  return { synced, remaining: remaining.length };
}
