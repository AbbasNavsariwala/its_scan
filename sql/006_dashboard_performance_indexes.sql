IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_team_submission_waaz_submitted_at')
  CREATE INDEX IX_team_submission_waaz_submitted_at
    ON dbo.team_submission(waaz_value, submitted_at DESC)
    INCLUDE (itsnumber, found_in_source, is_late, submitted_by_gmail);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_team_submission_waaz_found_late')
  CREATE INDEX IX_team_submission_waaz_found_late
    ON dbo.team_submission(waaz_value, found_in_source, is_late)
    INCLUDE (itsnumber, submitted_at);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_source_person_current_its_gender_age')
  CREATE INDEX IX_source_person_current_its_gender_age
    ON dbo.source_person_current(itsnumber, gender, age)
    INCLUDE (city, full_name);
