# ITS Scan

Admin and Team web app for managing source person records by ITS number and collecting Waaz attendance submissions.

## What Is Included
- React + TypeScript + Vite frontend.
- Azure Functions TypeScript API.
- Azure SQL migration scripts.
- Gmail allowlist + temporary-password auth.
- Admin dashboard, imports, source records, submissions, users, exports.
- Team ITS lookup and Waaz submission flow.

## Local Quick Start
1. Activate the project-local toolchain:
   ```bash
   source .venv/bin/activate
   node --version
   npm --version
   ```
2. Start Docker Desktop.
3. Install Azure Functions Core Tools.
4. Install frontend dependencies:
   ```bash
   npm install
   ```
5. Install API dependencies:
   ```bash
   cd api
   npm install
   ```
6. Copy environment examples:
   ```bash
   cp .env.example .env.local
   cp api/local.settings.example.json api/local.settings.json
   ```
7. Start and migrate local SQL Server-compatible database:
   ```bash
   npm run sql:up
   npm run sql:migrate
   npm run sql:seed -- your@gmail.com "TemporaryPassword123"
   ```
8. Start Azurite storage emulator in another terminal:
   ```bash
   source .venv/bin/activate
   npm run storage:dev
   ```
9. Start the API:
   ```bash
   cd api
   npm start
   ```
10. Start the frontend in another terminal:
    ```bash
    npm run dev
    ```

Full Azure and testing steps are in [SETUP.md](./SETUP.md).
