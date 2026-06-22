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

## Android APK Testing
The Android app is a separate Capacitor shell around the same React app. It uses the same Azure API and Azure SQL database as the webapp.

1. Install Android Studio and open it once so Android SDK/Gradle components are ready.
2. Build and sync the Android project:
   ```bash
   source .venv/bin/activate
   npm run android:build
   ```
3. Open the Android project:
   ```bash
   npm run android:open
   ```
4. In Android Studio, build or run the APK on a connected Android device.

The debug APK is generated at:
```bash
android/app/build/outputs/apk/debug/app-debug.apk
```

### Android OCR Scanner
The bundled CameraX/ML Kit scanner runs on-device and is disabled by default.

1. Run `sql/008_ocr_scanner_setting.sql` once on Azure SQL.
2. Deploy the Web/API changes.
3. In the Admin Web App, open **App Settings** and enable **Android OCR scanner**.
4. Install Android version `1.5` (`versionCode 6`) through MDM.

Android refreshes the OCR toggle after login and when the app returns to the foreground. Manual ITS entry remains available when OCR is disabled or camera permission is denied.

Android API config lives in `.env.android`:
```bash
VITE_API_BASE_URL=https://calm-sky-0375ed310.7.azurestaticapps.net/api
VITE_REDIRECT_TEAM_WEB_TO_ANDROID=false
```

Keep `VITE_REDIRECT_TEAM_WEB_TO_ANDROID=false` while testing so Team users can still use the webapp. Change it to `true` in a future web build only after Android Team testing is confirmed.
