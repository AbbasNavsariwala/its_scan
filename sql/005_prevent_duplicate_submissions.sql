IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_team_submission_itsnumber_waaz')
  CREATE UNIQUE INDEX UX_team_submission_itsnumber_waaz
    ON dbo.team_submission(itsnumber, waaz_value);
