IF NOT EXISTS (SELECT 1 FROM dbo.app_settings WHERE setting_key = 'ocr_scanner')
BEGIN
  INSERT INTO dbo.app_settings (setting_key, setting_value, updated_by_gmail)
  VALUES ('ocr_scanner', '{"enabled":false}', 'system');
END;
