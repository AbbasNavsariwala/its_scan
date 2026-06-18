IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_team_submission_itsnumber')
  CREATE INDEX IX_team_submission_itsnumber ON dbo.team_submission(itsnumber);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_team_submission_waaz_value')
  CREATE INDEX IX_team_submission_waaz_value ON dbo.team_submission(waaz_value);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_team_submission_submitted_at')
  CREATE INDEX IX_team_submission_submitted_at ON dbo.team_submission(submitted_at DESC);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_team_submission_found_in_source')
  CREATE INDEX IX_team_submission_found_in_source ON dbo.team_submission(found_in_source);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_team_submission_client_request_id')
  CREATE UNIQUE INDEX UX_team_submission_client_request_id
    ON dbo.team_submission(client_request_id)
    WHERE client_request_id IS NOT NULL;

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_source_person_current_lookup')
  CREATE INDEX IX_source_person_current_lookup
    ON dbo.source_person_current(is_current, itsnumber)
    INCLUDE (full_name, age, gender, city, state, country);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_source_person_history_itsnumber')
  CREATE INDEX IX_source_person_history_itsnumber
    ON dbo.source_person_history(itsnumber, is_current, effective_from DESC);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_import_batch_started_at')
  CREATE INDEX IX_import_batch_started_at
    ON dbo.import_batch(started_at DESC);
