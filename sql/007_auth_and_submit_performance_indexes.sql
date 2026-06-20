IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_app_users_gmail_active')
  CREATE INDEX IX_app_users_gmail_active
    ON dbo.app_users(gmail_id, active)
    INCLUDE (user_id, display_name, role, temp_password_hash);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_team_submission_named_non_source_lookup')
  CREATE INDEX IX_team_submission_named_non_source_lookup
    ON dbo.team_submission(found_in_source, itsnumber)
    INCLUDE (submitted_name);
