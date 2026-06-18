# SETUP.md - ITS Scan App Setup Guide

This guide sets up the app from an empty repo while keeping costs at zero.

Important: do not create any Azure resource that asks for a paid SKU, paid upgrade, Marketplace purchase, or non-free setting.

## 1. No Credit Card Reality Check
Azure has free tiers and free monthly grants, but regular Azure account signup may still require card verification. Microsoft documents Azure for Students as the no-credit-card Azure option, but it is only for eligible students.

Use this rule:
- If you are not eligible for Azure for Students and Azure asks for card details, stop the Azure setup.
- Continue local development for free.
- Deploy later only when you have a valid no-card Azure subscription path or you explicitly decide to use normal Azure verification.

References:
- Azure account and free services: https://azure.microsoft.com/en-us/pricing/purchase-options/azure-account
- Azure for Students: https://azure.microsoft.com/en-us/free/students
- Azure Static Web Apps pricing: https://azure.microsoft.com/en-us/pricing/details/app-service/static/

## 2. Local Prerequisites
Install these free local tools:
- Git
- Node.js LTS
- Visual Studio Code
- Azure Functions Core Tools
- Azure CLI
- Azurite for local Azure Functions storage emulation
- Docker Desktop
- SQL Server tooling such as Azure Data Studio or the `sqlcmd` command-line tool

Recommended checks:
```bash
git --version
node --version
npm --version
func --version
az version
```

If a tool is missing, install it before continuing.

On macOS, the simplest free Node.js install path is the official installer from https://nodejs.org. After installing, close and reopen the terminal, then run the version checks again.

This repo also supports a project-local Node.js install inside `.venv` using `nodeenv`. It has already been set up here with Node.js 22.16.0 and npm 10.9.2. To use it:
```bash
source .venv/bin/activate
node --version
npm --version
```

If you need to recreate it from scratch:
```bash
python3 -m venv .venv
.venv/bin/python -m pip install nodeenv
.venv/bin/nodeenv -p --node=22.16.0
source .venv/bin/activate
```

Azurite can be installed from the VS Code extension marketplace or with npm after Node.js is installed:
```bash
npm install -g azurite
```
Start it before running the API locally:
```bash
azurite
```

## 3. Create The Repository
1. Create a GitHub repository.
2. Clone it locally.
3. Add `AGENTS.md` and this `SETUP.md` to the repo root.
4. Commit the initial docs.

Example:
```bash
git init
git add AGENTS.md SETUP.md
git commit -m "Add app build instructions"
```

## 4. Create The Frontend
From the repo root:
```bash
npm create vite@latest . -- --template react-ts
npm install
npm run dev
```

Expected result:
- Vite dev server starts locally.
- The browser can open the local app URL printed by Vite.

Keep frontend changes small:
- First add routing.
- Then add login.
- Then add Team pages.
- Then add Admin pages.

## 5. Create The Azure Functions API
Create the API under `/api`:
```bash
mkdir api
cd api
func init --worker-runtime node --language typescript
```

Create endpoints in this order:
1. `POST /api/auth/login`
2. `GET /api/auth/me`
3. `GET /api/team/search-its`
4. `POST /api/team/submit`
5. Admin read endpoints
6. Admin import endpoints
7. Admin export endpoints

Run locally:
```bash
cd api
npm install
npm start
```

## 6. Add Local Environment Files
Create local-only settings for development.

Frontend `.env.local`:
```text
VITE_API_BASE_URL=http://localhost:7071/api
```

API `api/local.settings.json`:
```json
{
  "IsEncrypted": false,
  "Values": {
    "FUNCTIONS_WORKER_RUNTIME": "node",
    "AzureWebJobsStorage": "UseDevelopmentStorage=true",
    "SQL_CONNECTION_STRING": "",
    "JWT_SECRET": "replace-with-local-development-secret",
    "GOOGLE_API_KEY": ""
  },
  "Host": {
    "CORS": "http://localhost:5173",
    "CORSCredentials": false
  }
}
```

Do not commit real secrets. Ensure `.env.local` and `api/local.settings.json` are ignored by Git.

## 7. Database Setup For Local Development
For no-cost local development, use Docker SQL Server first. This keeps Azure account setup separate from app testing.

Start Docker Desktop, then run:
```bash
source .venv/bin/activate
npm run sql:up
npm run sql:migrate
npm run sql:seed -- your@gmail.com "TemporaryPassword123"
```

What this does:
- Starts a SQL Server-compatible Microsoft Azure SQL Edge container in Docker on `localhost:1433`.
- Creates the `its_scan` database.
- Runs `sql/001_create_tables.sql` and `sql/002_create_indexes.sql`.
- Seeds the first admin Gmail user with a bcrypt-hashed temporary password.

Local Docker SQL connection string:
```text
Server=tcp:localhost,1433;Database=its_scan;User ID=sa;Password=ItsScan_dev_2026!;Encrypt=true;TrustServerCertificate=true;
```

Helper commands:
```bash
npm run sql:up
npm run sql:migrate
npm run sql:seed -- your@gmail.com "TemporaryPassword123"
npm run sql:stop
CONFIRM_RESET=its-scan npm run sql:reset
```

`sql:stop` preserves data. `sql:reset` deletes the local SQL volume and starts fresh.

This Mac is Apple Silicon (`arm64`), so the Docker setup uses `mcr.microsoft.com/azure-sql-edge:latest` for local development instead of the x64 SQL Server 2022 container that can crash under emulation on M1.

Alternative local database options:
- SQL Server Developer Edition installed directly on a machine.
- Azure SQL only if you already have a no-cost/no-card Azure path available.

Create SQL scripts under `/sql`:
- `001_create_tables.sql`
- `002_create_indexes.sql`
- `003_seed_admin.sql`

Apply scripts in order. The schema should match `AGENTS.md`.

Seed the first admin user with:
- Gmail ID
- Display name
- Role `admin`
- Active flag
- Hashed temporary password

Never store the plain temporary password in the database.

## 8. Local Build And Test Order
Test locally before touching Azure:
1. Login API accepts a seeded admin user.
2. Frontend login stores and sends the session token.
3. Team ITS search returns only `itsnumber` and `full_name`.
4. Team submit stores found ITS submissions.
5. Team submit stores not-found ITS submissions with default name `Mehman` when blank.
6. Admin CSV import validates rows and updates SCD history.
7. Admin dashboard returns counts and chart data.
8. Drilldown filters work.
9. CSV exports respect filters.
10. Google Sheet import works after CSV import is stable.

Suggested local test script:
1. Run `npm install`.
2. Run `cd api && npm install`.
3. Copy `.env.example` to `.env.local`.
4. Copy `api/local.settings.example.json` to `api/local.settings.json`.
5. Start Docker Desktop.
6. Start SQL Server:
   ```bash
   npm run sql:up
   ```
7. Run migrations:
   ```bash
   npm run sql:migrate
   ```
8. Seed the first admin:
   ```bash
   npm run sql:seed -- your@gmail.com "TemporaryPassword123"
   ```
9. Confirm `api/local.settings.json` uses the Docker SQL connection string.
10. Start Azurite in a separate terminal:
    ```bash
    source .venv/bin/activate
    npm run storage:dev
    ```
11. Start the API:
    ```bash
    cd api
    npm start
    ```
12. Start the frontend in a second terminal:
    ```bash
    npm run dev
    ```
13. Log in with the seeded Gmail ID and temporary password.
14. Import `sql/sample-import.csv` from the Admin CSV Import page.
15. Use Team Submit to search for prefix `12`, select `12345678`, and save a submission.
16. Submit an 8-digit ITS number that is not in the source data and leave the name blank; verify it saves as `Mehman`.
17. Open Admin Dashboard, Submissions, Source Records, and CSV exports.

## 9. Azure Setup With Free-Tier Targets Only
Only continue if Azure allows you to create resources without violating your no-card/no-cost requirement.

Target resources:
- Azure Static Web Apps Free for frontend hosting.
- Azure Functions on a Consumption-compatible plan with free monthly grant.
- Azure SQL Database free offer or free monthly amount where available.

Before creating each resource:
1. Confirm the selected SKU/tier is free.
2. Confirm there is no paid Marketplace item.
3. Confirm there is no paid support plan.
4. Confirm logs/monitoring settings do not add paid retention or paid ingestion.
5. If Azure shows a cost estimate above zero, stop.

## 9A. Create Or Confirm Your Azure Account
1. Go to https://azure.microsoft.com/en-us/pricing/purchase-options/azure-account.
2. Choose the account path available to you.
3. If you are not an eligible student and Azure asks for card verification, stop under the no-credit-card requirement.
4. If you already have an Azure subscription, open https://portal.azure.com.
5. In the Azure Portal, search for `Cost Management`.
6. Confirm you can view the subscription and cost area before creating resources.
7. Create a budget or alert if your subscription allows it for free.

No workaround should be used for Azure for Students. Use it only if you are actually eligible.

## 9B. Create A Resource Group
1. In Azure Portal, search for `Resource groups`.
2. Select `Create`.
3. Choose your subscription.
4. Name the group `rg-its-scan-free`.
5. Choose a nearby region.
6. Review the cost. It should be zero because a resource group itself is free.
7. Create the resource group.

## 10. Azure Static Web Apps
1. Open Azure Portal.
2. Create Static Web App.
3. Choose the Free plan.
4. Connect the GitHub repository.
5. Set app location to the frontend root.
6. Set API location to `/api`.
7. Set output location to `dist`.
8. Review the estimated cost. It must be zero before creating.

Detailed settings:
- Resource group: `rg-its-scan-free`
- Name: `swa-its-scan`
- Plan type: `Free`
- Deployment source: GitHub
- Organization/repository/branch: your repo and main branch
- Build preset: React
- App location: `/`
- API location: `api`
- Output location: `dist`

After creating, Azure adds a GitHub Actions workflow. Keep the generated workflow only if it uses the same app/API/output locations above.

## 11. Azure SQL Database
1. Create an Azure SQL Database only if a free offer/free monthly amount is available in your subscription.
2. Choose the smallest free/serverless-compatible configuration shown by Azure.
3. Avoid provisioned paid compute.
4. Avoid paid backup/retention add-ons beyond the free/default minimum.
5. Add your local IP only while developing.
6. Run `/sql` migrations.
7. Store the connection string in Azure app settings, not in source control.

If Azure asks for card details or shows non-zero cost, stop and keep using local SQL.

Detailed settings to look for:
- Resource group: `rg-its-scan-free`
- Database name: `sqldb-its-scan`
- Server name: globally unique, such as `sql-its-scan-yourname`
- Authentication: SQL authentication is simplest for MVP
- Compute: free offer/free monthly amount/serverless free allocation only
- Networking: allow your current IP while running migrations
- Additional settings: no paid sample data or paid add-ons

After creation:
1. Open the SQL Database.
2. Copy the ADO.NET connection string.
3. Replace username and password locally only.
4. Run `sql/001_create_tables.sql`, `sql/002_create_indexes.sql`, and `sql/003_seed_admin.sql`.
5. Do not commit the connection string.

## 12. Azure Functions Configuration
1. Use the Static Web Apps integrated API if available for the project shape.
2. Otherwise create a Function App only on a free/Consumption-compatible plan.
3. Add app settings:
   - `SQL_CONNECTION_STRING`
   - `JWT_SECRET`
4. Do not enable paid Application Insights settings unless you have confirmed they stay within free limits.

For Static Web Apps integrated API:
1. Open the Static Web App in Azure Portal.
2. Go to `Configuration`.
3. Add application settings:
   - `SQL_CONNECTION_STRING`
   - `JWT_SECRET`
4. Save the settings.
5. Restart/redeploy if Azure asks.

Use a long random value for `JWT_SECRET`. Do not reuse the local development secret.

## 12A. Deploy From GitHub
1. Commit all files.
2. Push to GitHub.
3. Open the repository on GitHub.
4. Go to `Actions`.
5. Open the Azure Static Web Apps workflow.
6. Confirm the build succeeds.
7. Open the Static Web App resource in Azure Portal.
8. Copy the production URL.

If the GitHub Action fails:
- Check Node.js version in the workflow.
- Check that root install/build works.
- Check that `/api` install/build works.
- Confirm app location is `/`, API location is `api`, output is `dist`.

## 12B. Production Smoke Test
Use the Static Web Apps production URL:
1. Open `/login`.
2. Log in with the seeded admin Gmail and temporary password.
3. Open `/admin/import-csv`.
4. Upload `sql/sample-import.csv`.
5. Confirm the import summary shows inserted rows.
6. Open `/team/submit`.
7. Type `12` and confirm ITS suggestions appear.
8. Select `12345678`.
9. Submit a Waaz value.
10. Submit another 8-digit ITS number that is not in source; leave name blank.
11. Open `/admin/dashboard`.
12. Confirm cards and charts update.
13. Open `/admin/submissions`.
14. Click Export CSV.
15. Open `/admin/source-records`.
16. Click Export CSV.
17. Open `/admin/import-batches`.
18. Confirm the import batch appears.

## 13. Google Sheets Import
Add this only after CSV import works.

Use Google Sheets as an import source only:
- Admin enters Google Sheet ID.
- Admin enters sheet tab name.
- Admin enters header row number.
- API reads a publicly shared sheet through Google's CSV export and runs the same validation and SCD import logic as CSV.

Do not use Google Sheets as the operational database.

## 14. Cost-Control Checklist
Before deployment:
- Static Web Apps plan is Free.
- Functions plan is free/Consumption-compatible.
- SQL Database is explicitly free offer/free monthly amount.
- No paid Marketplace resources are selected.
- No paid support plan is selected.
- Monitoring/log retention is free or disabled.
- Budgets/alerts are configured if the subscription supports them for free.
- Resource names and regions are documented.

After testing:
- Delete unused resources.
- Disable any resource you are not actively using.
- Re-check Azure Cost Management for unexpected charges or forecasts.

## 15. Stop Conditions
Stop and ask before proceeding if:
- Azure asks for a credit card and the current requirement is no credit card.
- Azure shows a non-zero monthly estimate.
- A feature requires a paid SKU.
- A dependency requires a paid account.
- A deployment step would expose secrets.
