import { getPool, sql } from "./db.js";

const settingKey = "ocr_scanner";

export type OcrScannerSetting = {
  enabled: boolean;
};

export const defaultOcrScannerSetting: OcrScannerSetting = {
  enabled: false
};

export async function getOcrScannerSetting(): Promise<OcrScannerSetting> {
  const pool = await getPool();
  const result = await pool
    .request()
    .input("setting_key", sql.NVarChar(100), settingKey)
    .query("SELECT setting_value FROM dbo.app_settings WHERE setting_key = @setting_key");

  if (!result.recordset[0]) {
    return defaultOcrScannerSetting;
  }

  return {
    ...defaultOcrScannerSetting,
    ...JSON.parse(result.recordset[0].setting_value)
  };
}

export async function saveOcrScannerSetting(setting: OcrScannerSetting, updatedByGmail: string) {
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
