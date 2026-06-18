IF OBJECT_ID('dbo.app_users', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.app_users (
    user_id INT IDENTITY(1,1) PRIMARY KEY,
    gmail_id NVARCHAR(255) UNIQUE NOT NULL,
    display_name NVARCHAR(255) NULL,
    role NVARCHAR(20) NOT NULL CHECK (role IN ('admin','team')),
    temp_password_hash NVARCHAR(255) NOT NULL,
    active BIT NOT NULL CONSTRAINT DF_app_users_active DEFAULT 1,
    created_at DATETIME2 NOT NULL CONSTRAINT DF_app_users_created_at DEFAULT SYSUTCDATETIME(),
    updated_at DATETIME2 NOT NULL CONSTRAINT DF_app_users_updated_at DEFAULT SYSUTCDATETIME()
  );
END;

IF OBJECT_ID('dbo.source_person_current', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.source_person_current (
    itsnumber CHAR(8) PRIMARY KEY,
    full_name NVARCHAR(255) NULL,
    age INT NULL,
    gender NVARCHAR(50) NULL,
    phone NVARCHAR(50) NULL,
    email NVARCHAR(255) NULL,
    city NVARCHAR(100) NULL,
    state NVARCHAR(100) NULL,
    country NVARCHAR(100) NULL,
    extra_json NVARCHAR(MAX) NULL,
    row_hash VARBINARY(32) NOT NULL,
    effective_from DATETIME2 NOT NULL CONSTRAINT DF_source_current_effective_from DEFAULT SYSUTCDATETIME(),
    effective_to DATETIME2 NULL,
    is_current BIT NOT NULL CONSTRAINT DF_source_current_is_current DEFAULT 1,
    created_at DATETIME2 NOT NULL CONSTRAINT DF_source_current_created_at DEFAULT SYSUTCDATETIME(),
    updated_at DATETIME2 NOT NULL CONSTRAINT DF_source_current_updated_at DEFAULT SYSUTCDATETIME()
  );
END;

IF OBJECT_ID('dbo.source_person_history', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.source_person_history (
    history_id BIGINT IDENTITY(1,1) PRIMARY KEY,
    itsnumber CHAR(8) NOT NULL,
    full_name NVARCHAR(255) NULL,
    age INT NULL,
    gender NVARCHAR(50) NULL,
    phone NVARCHAR(50) NULL,
    email NVARCHAR(255) NULL,
    city NVARCHAR(100) NULL,
    state NVARCHAR(100) NULL,
    country NVARCHAR(100) NULL,
    extra_json NVARCHAR(MAX) NULL,
    row_hash VARBINARY(32) NOT NULL,
    effective_from DATETIME2 NOT NULL,
    effective_to DATETIME2 NULL,
    is_current BIT NOT NULL,
    load_batch_id BIGINT NULL,
    created_at DATETIME2 NOT NULL CONSTRAINT DF_source_history_created_at DEFAULT SYSUTCDATETIME()
  );
END;

IF OBJECT_ID('dbo.team_submission', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.team_submission (
    submission_id BIGINT IDENTITY(1,1) PRIMARY KEY,
    itsnumber CHAR(8) NOT NULL,
    waaz_value NVARCHAR(20) NOT NULL CHECK (waaz_value IN ('2-Waaz','3-Waaz','4-Waaz','5-Waaz','6-Waaz','7-Waaz','8-Waaz','9-Waaz','10-Waaz')),
    submitted_name NVARCHAR(255) NULL,
    found_in_source BIT NOT NULL,
    source_full_name NVARCHAR(255) NULL,
    submitted_by_user_id INT NULL,
    submitted_by_gmail NVARCHAR(255) NOT NULL,
    submitted_at DATETIME2 NOT NULL CONSTRAINT DF_team_submission_submitted_at DEFAULT SYSUTCDATETIME(),
    client_request_id NVARCHAR(100) NULL,
    CONSTRAINT FK_team_submission_user FOREIGN KEY (submitted_by_user_id) REFERENCES dbo.app_users(user_id)
  );
END;

IF OBJECT_ID('dbo.import_batch', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.import_batch (
    load_batch_id BIGINT IDENTITY(1,1) PRIMARY KEY,
    source_type NVARCHAR(20) NOT NULL CHECK (source_type IN ('csv','google_sheet')),
    file_name NVARCHAR(255) NULL,
    google_sheet_id NVARCHAR(255) NULL,
    google_sheet_tab NVARCHAR(255) NULL,
    rows_received INT NOT NULL CONSTRAINT DF_import_batch_rows_received DEFAULT 0,
    rows_inserted INT NOT NULL CONSTRAINT DF_import_batch_rows_inserted DEFAULT 0,
    rows_updated INT NOT NULL CONSTRAINT DF_import_batch_rows_updated DEFAULT 0,
    rows_unchanged INT NOT NULL CONSTRAINT DF_import_batch_rows_unchanged DEFAULT 0,
    rows_error INT NOT NULL CONSTRAINT DF_import_batch_rows_error DEFAULT 0,
    status NVARCHAR(20) NOT NULL CONSTRAINT DF_import_batch_status DEFAULT 'started',
    started_by_gmail NVARCHAR(255) NOT NULL,
    started_at DATETIME2 NOT NULL CONSTRAINT DF_import_batch_started_at DEFAULT SYSUTCDATETIME(),
    finished_at DATETIME2 NULL,
    error_message NVARCHAR(MAX) NULL
  );
END;
