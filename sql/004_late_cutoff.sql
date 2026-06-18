IF COL_LENGTH('dbo.team_submission', 'is_late') IS NULL
BEGIN
  ALTER TABLE dbo.team_submission
    ADD is_late BIT NOT NULL CONSTRAINT DF_team_submission_is_late DEFAULT 0;
END;

IF COL_LENGTH('dbo.team_submission', 'late_evaluated_at') IS NULL
BEGIN
  ALTER TABLE dbo.team_submission
    ADD late_evaluated_at DATETIME2 NULL;
END;

IF OBJECT_ID('dbo.app_settings', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.app_settings (
    setting_key NVARCHAR(100) NOT NULL PRIMARY KEY,
    setting_value NVARCHAR(MAX) NOT NULL,
    updated_by_gmail NVARCHAR(255) NOT NULL,
    updated_at DATETIME2 NOT NULL CONSTRAINT DF_app_settings_updated_at DEFAULT SYSUTCDATETIME()
  );
END;

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_team_submission_is_late_submitted_at')
  CREATE INDEX IX_team_submission_is_late_submitted_at
    ON dbo.team_submission(is_late, submitted_at DESC);
