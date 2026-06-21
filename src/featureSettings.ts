import { apiFetch } from "./api";

const ocrSettingKey = "its-scan-ocr-setting";

export type OcrScannerSetting = {
  enabled: boolean;
};

export function getCachedOcrScannerSetting(): OcrScannerSetting {
  const raw = localStorage.getItem(ocrSettingKey);
  if (!raw) return { enabled: false };
  try {
    return { enabled: Boolean((JSON.parse(raw) as OcrScannerSetting).enabled) };
  } catch {
    localStorage.removeItem(ocrSettingKey);
    return { enabled: false };
  }
}

export async function refreshOcrScannerSetting() {
  const payload = await apiFetch<{ setting: OcrScannerSetting }>("/team/settings/ocr-scanner");
  const setting = { enabled: Boolean(payload.setting.enabled) };
  localStorage.setItem(ocrSettingKey, JSON.stringify(setting));
  return setting;
}

export function cacheOcrScannerSetting(setting: OcrScannerSetting) {
  localStorage.setItem(ocrSettingKey, JSON.stringify(setting));
}
