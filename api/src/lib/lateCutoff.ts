import { getPool, sql } from "./db.js";

const settingKey = "late_cutoff";

export type LateCutoffSetting = {
  enabled: boolean;
  cutoffTime: string;
  timezone: string;
  effectiveDate: string;
};

export const defaultLateCutoff: LateCutoffSetting = {
  enabled: false,
  cutoffTime: "10:30",
  timezone: "America/New_York",
  effectiveDate: "1970-01-01"
};

function localDateFor(date: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(date);

  const year = parts.find((part) => part.type === "year")?.value ?? "1970";
  const month = parts.find((part) => part.type === "month")?.value ?? "01";
  const day = parts.find((part) => part.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

export function validateLateCutoffSetting(value: LateCutoffSetting) {
  const errors: string[] = [];

  if (typeof value.enabled !== "boolean") {
    errors.push("enabled must be boolean");
  }

  if (!/^\d{2}:\d{2}$/.test(value.cutoffTime)) {
    errors.push("cutoffTime must use HH:mm");
  } else {
    const [hour, minute] = value.cutoffTime.split(":").map(Number);
    if (hour > 23 || minute > 59) {
      errors.push("cutoffTime must be a valid 24-hour time");
    }
  }

  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value.timezone }).format(new Date());
  } catch {
    errors.push("timezone must be a valid IANA timezone");
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(value.effectiveDate)) {
    errors.push("effectiveDate must use YYYY-MM-DD");
  }

  return errors;
}

export async function getLateCutoffSetting(): Promise<LateCutoffSetting> {
  const pool = await getPool();
  const result = await pool
    .request()
    .input("setting_key", sql.NVarChar(100), settingKey)
    .query("SELECT setting_value FROM dbo.app_settings WHERE setting_key = @setting_key");

  if (!result.recordset[0]) {
    return defaultLateCutoff;
  }

  return {
    ...defaultLateCutoff,
    ...JSON.parse(result.recordset[0].setting_value)
  };
}

export async function saveLateCutoffSetting(setting: LateCutoffSetting, updatedByGmail: string) {
  const pool = await getPool();
  await pool
    .request()
    .input("setting_key", sql.NVarChar(100), settingKey)
    .input("setting_value", sql.NVarChar(sql.MAX), JSON.stringify(setting))
    .input("updated_by_gmail", sql.NVarChar(255), updatedByGmail)
    .query(`
      MERGE dbo.app_settings AS target
      USING (SELECT @setting_key AS setting_key) AS source
      ON target.setting_key = source.setting_key
      WHEN MATCHED THEN
        UPDATE SET setting_value = @setting_value,
                   updated_by_gmail = @updated_by_gmail,
                   updated_at = SYSUTCDATETIME()
      WHEN NOT MATCHED THEN
        INSERT (setting_key, setting_value, updated_by_gmail)
        VALUES (@setting_key, @setting_value, @updated_by_gmail);
    `);
}

export function isSubmissionLate(submittedAt: Date, setting: LateCutoffSetting) {
  if (!setting.enabled) {
    return false;
  }

  const localParts = new Intl.DateTimeFormat("en-US", {
    timeZone: setting.timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).formatToParts(submittedAt);

  const year = localParts.find((part) => part.type === "year")?.value ?? "1970";
  const month = localParts.find((part) => part.type === "month")?.value ?? "01";
  const day = localParts.find((part) => part.type === "day")?.value ?? "01";
  const localDate = `${year}-${month}-${day}`;

  if (localDate < setting.effectiveDate) {
    return false;
  }

  let hour = Number(localParts.find((part) => part.type === "hour")?.value ?? "0");
  if (hour === 24) {
    hour = 0;
  }
  const minute = Number(localParts.find((part) => part.type === "minute")?.value ?? "0");
  const [cutoffHour, cutoffMinute] = setting.cutoffTime.split(":").map(Number);

  return hour * 60 + minute > cutoffHour * 60 + cutoffMinute;
}

export function settingWithEffectiveDate(value: Omit<LateCutoffSetting, "effectiveDate">): LateCutoffSetting {
  return {
    ...value,
    effectiveDate: localDateFor(new Date(), value.timezone)
  };
}

export async function recalculateLateSubmissions(setting: LateCutoffSetting) {
  const pool = await getPool();
  const rows = await pool.request().query("SELECT submission_id, submitted_at FROM dbo.team_submission");

  for (const row of rows.recordset) {
    await pool
      .request()
      .input("submission_id", sql.BigInt, row.submission_id)
      .input("is_late", sql.Bit, isSubmissionLate(new Date(row.submitted_at), setting))
      .query(`
        UPDATE dbo.team_submission
        SET is_late = @is_late,
            late_evaluated_at = SYSUTCDATETIME()
        WHERE submission_id = @submission_id
      `);
  }

  return rows.recordset.length;
}
