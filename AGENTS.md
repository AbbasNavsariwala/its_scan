# AGENTS.md - ITS Scan Admin And Team App

## Product Goal
Build a secure Admin and Team web app for managing attendee/member records keyed by ITS number.

The app has two role-based experiences:
- Admin App: user management, dashboard, imports, source records, submission drilldowns, and CSV export.
- Team App: fast ITS lookup and Waaz submission.

Azure SQL is the source of truth. Excel and Google Sheets may only be import sources.

## Build Rules For Codex
- Work in small, reviewable edits. Prefer a sequence of focused changes over one large rewrite.
- Build MVP behavior first, then add secondary features.
- Treat every change as performance-sensitive. Prefer indexed queries, small payloads, bounded result sets, and targeted refreshes over loading entire tables.
- Design for weak or near-zero network. Use browser cache, local staging queues, optimistic UI, retry/sync flows, and stale-while-refresh patterns where they protect Team or Admin workflows.
- Dashboard and record-loading interactions should feel near-instant. Use cached data immediately and keep refreshes fast enough that normal Dashboard work targets milliseconds, not multi-second waits.
- Do not add features outside this file unless explicitly requested.
- Use only free Azure tiers or free monthly grants. If Azure asks for a paid SKU, paid upgrade, Marketplace purchase, or non-free component, stop and ask before proceeding.
- Do not suggest workarounds for Azure for Students eligibility or credit card requirements.
- Store secrets in environment variables or local ignored settings files. Never commit real credentials.

## Recommended Stack
- Frontend: React, TypeScript, Vite.
- Hosting: Azure Static Web Apps Free.
- API: Azure Functions with Node.js/TypeScript on a free/Consumption-compatible plan.
- Database: Azure SQL Database free offer or free monthly amount where available.
- Auth: app-level Gmail allowlist plus temporary password hash stored in the database.
- Optional import source: Google Sheets API after CSV import works.

## Routes
- `/login`
- `/admin/dashboard`
- `/admin/users`
- `/admin/import-csv`
- `/admin/import-google-sheet`
- `/admin/source-records`
- `/admin/submissions`
- `/admin/import-batches`
- `/team/submit`
- `/team/my-submissions`

## Authentication
Login flow:
1. User enters Gmail ID.
2. User enters temporary password.
3. API validates `gmail_id`, `temp_password_hash`, and `active`.
4. API returns a secure session token/JWT with role `admin` or `team`.
5. Frontend calls protected APIs with the session token.

Requirements:
- Store only password hashes.
- All APIs require authentication except login.
- Admin APIs require `role = admin`.
- Team APIs allow `role in ('admin', 'team')`.
- Do not trust frontend role checks.
- Never expose password hashes.

## Data Model
Use Azure SQL tables:

### `dbo.app_users`
- `user_id INT IDENTITY PRIMARY KEY`
- `gmail_id NVARCHAR(255) UNIQUE NOT NULL`
- `display_name NVARCHAR(255) NULL`
- `role NVARCHAR(20) NOT NULL CHECK role IN ('admin','team')`
- `temp_password_hash NVARCHAR(255) NOT NULL`
- `active BIT NOT NULL DEFAULT 1`
- `created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()`
- `updated_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()`

### `dbo.source_person_current`
- `itsnumber CHAR(8) PRIMARY KEY`
- `full_name NVARCHAR(255) NULL`
- `age INT NULL`
- `gender NVARCHAR(50) NULL`
- `phone NVARCHAR(50) NULL`
- `email NVARCHAR(255) NULL`
- `city NVARCHAR(100) NULL`
- `state NVARCHAR(100) NULL`
- `country NVARCHAR(100) NULL`
- `extra_json NVARCHAR(MAX) NULL`
- `row_hash VARBINARY(32) NOT NULL`
- `effective_from DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()`
- `effective_to DATETIME2 NULL`
- `is_current BIT NOT NULL DEFAULT 1`
- `created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()`
- `updated_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()`

### `dbo.source_person_history`
- Same person fields as current table.
- Add `history_id BIGINT IDENTITY PRIMARY KEY`.
- Add `load_batch_id BIGINT NULL`.
- Preserve previous versions with `effective_from`, `effective_to`, and `is_current`.

### `dbo.team_submission`
- `submission_id BIGINT IDENTITY PRIMARY KEY`
- `itsnumber CHAR(8) NOT NULL`
- `waaz_value NVARCHAR(20) NOT NULL CHECK waaz_value IN ('2-Waaz','3-Waaz','4-Waaz','5-Waaz','6-Waaz','7-Waaz','8-Waaz','9-Waaz','10-Waaz')`
- `submitted_name NVARCHAR(255) NULL`
- `found_in_source BIT NOT NULL`
- `source_full_name NVARCHAR(255) NULL`
- `submitted_by_user_id INT NULL`
- `submitted_by_gmail NVARCHAR(255) NOT NULL`
- `submitted_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()`
- `client_request_id NVARCHAR(100) NULL`

Indexes:
- `IX_team_submission_itsnumber`
- `IX_team_submission_waaz_value`
- `IX_team_submission_submitted_at`
- `IX_team_submission_found_in_source`
- Optional unique filtered index on `client_request_id` when not null.

Important: do not make `itsnumber` the primary key in `team_submission`; every team submission must be preserved.

### `dbo.import_batch`
- `load_batch_id BIGINT IDENTITY PRIMARY KEY`
- `source_type NVARCHAR(20) NOT NULL CHECK source_type IN ('csv','google_sheet')`
- `file_name NVARCHAR(255) NULL`
- `google_sheet_id NVARCHAR(255) NULL`
- `google_sheet_tab NVARCHAR(255) NULL`
- `rows_received INT NOT NULL DEFAULT 0`
- `rows_inserted INT NOT NULL DEFAULT 0`
- `rows_updated INT NOT NULL DEFAULT 0`
- `rows_unchanged INT NOT NULL DEFAULT 0`
- `rows_error INT NOT NULL DEFAULT 0`
- `status NVARCHAR(20) NOT NULL DEFAULT 'started'`
- `started_by_gmail NVARCHAR(255) NOT NULL`
- `started_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()`
- `finished_at DATETIME2 NULL`
- `error_message NVARCHAR(MAX) NULL`

## Import Rules
Implement SCD Type 2 logic for `source_person_current` and `source_person_history`.

For each incoming record:
1. Validate `itsnumber` is exactly 8 digits.
2. Normalize fields by trimming spaces and converting blanks to null.
3. Compute `row_hash` over business columns: `full_name`, `age`, `gender`, `phone`, `email`, `city`, `state`, `country`, and `extra_json`.
4. If `itsnumber` does not exist, insert into current and history.
5. If `row_hash` is unchanged, count as unchanged.
6. If `row_hash` changed, close the previous history row, update current, and insert a new current history row.

Expected CSV columns:
- `itsnumber`, `full_name`, `age`, `gender`, `phone`, `email`, `city`, `state`, `country`

Allow extra columns and store them in `extra_json`.

## API Endpoints
Auth:
- `POST /api/auth/login`
- `POST /api/auth/logout`
- `GET /api/auth/me`

Admin:
- `GET /api/manage/dashboard`
- `GET /api/manage/dashboard/drilldown`
- `GET /api/manage/source-records`
- `GET /api/manage/source-records/export`
- `GET /api/manage/submissions`
- `GET /api/manage/submissions/export`
- `GET /api/manage/submissions/grouped-by-its`
- `POST /api/manage/users`
- `GET /api/manage/import-batches`
- `GET /api/manage/import-batches/export`
- `POST /api/manage/import/csv`
- `POST /api/manage/import/google-sheet`

Azure Functions reserves built-in `/admin/*` routes. Keep visible frontend pages under `/admin/*`, but use `/api/manage/*` for Admin API endpoints.

Team:
- `GET /api/team/search-its?prefix=245`
- `POST /api/team/submit`
- `GET /api/team/my-submissions`

## Admin Features
- Dashboard cards for total source records, submissions, unique ITS submitted, found/not found counts, latest import status, and recent submissions.
- Charts for Waaz, age bands, gender, location, found/not found, and submissions over time where useful.
- Filters for Waaz, age band, gender, location, submitted by, date range, and found/not found.
- Clickable cards and chart segments open filtered drilldown tables.
- CSV export for source records, submissions, import batches, and every dashboard drilldown.
- User management for creating admin/team users with Gmail ID and temporary password.
- CSV import first; Google Sheet import only after CSV import works.

## Team Features
- `/team/submit` has a Waaz dropdown from `2-Waaz` through `10-Waaz`.
- ITS input accepts digits only with max length 8.
- Search after 2 or 3 digits and show matching ITS numbers plus names.
- If a match is selected, submit `waaz_value` and `itsnumber`; API derives source fields.
- If not found, show optional name; default empty name to `Mehman`.
- Every submit creates a new `team_submission` row.

## Frontend UX
- Mobile-friendly and simple.
- Large inputs for the Team App.
- Fast ITS search suggestions.
- Clear success message after submit.
- Prevent duplicate accidental clicks.
- Admin imports show inserted, updated, unchanged, and error counts.
- Drilldown tables include an Export CSV button.

## Build Order
1. Project setup: Vite app, Azure Functions API, shared types, env files.
2. Database: SQL migrations, connection helper, seed admin script.
3. Auth: login API, password hashing, JWT/session token, role middleware, login page.
4. Team App: Waaz dropdown, ITS prefix search, found/not-found submit flow.
5. Admin App: dashboard, charts, drilldowns, tables, filters, CSV export, user management.
6. Import: CSV upload and SCD logic first, then Google Sheet import.
7. Deployment: Azure Static Web Apps, Azure Functions, Azure SQL free-tier configuration only.

## Acceptance Criteria
- Admin and team users can log in with Gmail ID and temporary password.
- Admin can upload CSV and see insert/update/unchanged/error counts.
- Admin can import from Google Sheet after CSV import is working.
- SCD history is preserved when source data changes.
- Team member can submit found and not-found ITS numbers.
- Every team submission is preserved as a separate history row.
- Dashboard has age, gender, location, Waaz, and found/not-found charts.
- Dashboard cards and chart segments drill down to filtered details.
- Admin can export source records, submissions, import batches, and drilldown results to CSV.
