import { app, type HttpRequest } from "@azure/functions";
import bcrypt from "bcryptjs";
import { getPool, sql } from "../lib/db.js";
import { csvResponse, errorResponse, json, requireAuth, requireRole } from "../lib/http.js";
import { fetchPublicGoogleSheetCsv, importCsvText } from "../lib/importService.js";
import {
  getLateCutoffSetting,
  recalculateLateSubmissions,
  saveLateCutoffSetting,
  settingWithEffectiveDate,
  validateLateCutoffSetting,
  type LateCutoffSetting
} from "../lib/lateCutoff.js";
import { applySubmissionFilters, getDashboard, getFilters } from "../lib/queries.js";
import { toCsv } from "../lib/csv.js";

type CreateUserBody = {
  gmailId?: string;
  displayName?: string;
  role?: "admin" | "team";
  temporaryPassword?: string;
};

type CsvImportBody = {
  csvText?: string;
  fileName?: string;
};

type GoogleImportBody = {
  googleSheetId?: string;
  tabName?: string;
  headerRow?: number;
};

type LateCutoffBody = Partial<LateCutoffSetting>;

const sourceRecordSelect = `
  itsnumber AS [Mumin Id],
  JSON_VALUE(extra_json, '$.hof_id') AS [Hof Id],
  full_name AS Fullname,
  gender AS Gender,
  age AS Age,
  JSON_VALUE(extra_json, '$.jamaat') AS Jamaat,
  JSON_VALUE(extra_json, '$.idara') AS Idara,
  JSON_VALUE(extra_json, '$.category') AS Category,
  JSON_VALUE(extra_json, '$.prefix') AS Prefix,
  JSON_VALUE(extra_json, '$.title') AS Title,
  JSON_VALUE(extra_json, '$.venue_waaz') AS [Venue (Waaz)],
  city AS City,
  JSON_VALUE(extra_json, '$.local_mehman') AS [Local/Mehman],
  JSON_VALUE(extra_json, '$.arr_place_date') AS [Arr Place Date],
  JSON_VALUE(extra_json, '$.flight_code') AS [Flight Code],
  JSON_VALUE(extra_json, '$.whatsapp_link_clicked') AS [Whatsapp Link Clicked?],
  JSON_VALUE(extra_json, '$.daily_trans') AS [Daily Trans],
  JSON_VALUE(extra_json, '$.acc_arranged_at') AS [Acc Arranged At],
  JSON_VALUE(extra_json, '$.acc_zone') AS [Acc. Zone],
  effective_from,
  updated_at
`;

const submissionSourceDetailSelect = `
  p.full_name AS source_current_name,
  p.age AS source_age,
  p.gender AS source_gender,
  JSON_VALUE(p.extra_json, '$.hof_id') AS source_hof_id,
  JSON_VALUE(p.extra_json, '$.jamaat') AS source_jamaat,
  JSON_VALUE(p.extra_json, '$.idara') AS source_idara,
  JSON_VALUE(p.extra_json, '$.category') AS source_category,
  JSON_VALUE(p.extra_json, '$.prefix') AS source_prefix,
  JSON_VALUE(p.extra_json, '$.title') AS source_title,
  JSON_VALUE(p.extra_json, '$.venue_waaz') AS source_venue_waaz,
  p.city AS source_city,
  JSON_VALUE(p.extra_json, '$.local_mehman') AS source_local_mehman,
  JSON_VALUE(p.extra_json, '$.arr_place_date') AS source_arr_place_date,
  JSON_VALUE(p.extra_json, '$.flight_code') AS source_flight_code,
  JSON_VALUE(p.extra_json, '$.whatsapp_link_clicked') AS source_whatsapp_link_clicked,
  JSON_VALUE(p.extra_json, '$.daily_trans') AS source_daily_trans,
  JSON_VALUE(p.extra_json, '$.acc_arranged_at') AS source_acc_arranged_at,
  JSON_VALUE(p.extra_json, '$.acc_zone') AS source_acc_zone
`;

app.http("admin-dashboard", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "manage/dashboard",
  handler: async (request: HttpRequest) => {
    try {
      const user = requireAuth(request);
      requireRole(user, ["admin"]);
      const dashboard = await getDashboard(getFilters(new URL(request.url).searchParams));
      return json(200, dashboard);
    } catch (error) {
      return errorResponse(error);
    }
  }
});

app.http("admin-dashboard-drilldown", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "manage/dashboard/drilldown",
  handler: async (request: HttpRequest) => {
    try {
      const user = requireAuth(request);
      requireRole(user, ["admin"]);
      const pool = await getPool();
      const sqlRequest = pool.request();
      const where = applySubmissionFilters(sqlRequest, getFilters(new URL(request.url).searchParams));
      const result = await sqlRequest.query(`
        SELECT TOP 500 s.*, p.full_name AS source_current_name, p.age, p.gender, p.city, p.state, p.country
        FROM dbo.team_submission s
        LEFT JOIN dbo.source_person_current p ON p.itsnumber = s.itsnumber
        WHERE ${where}
        ORDER BY s.submitted_at DESC
      `);
      return json(200, { rows: result.recordset });
    } catch (error) {
      return errorResponse(error);
    }
  }
});

app.http("admin-source-records", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "manage/source-records",
  handler: async (request: HttpRequest) => {
    try {
      const user = requireAuth(request);
      requireRole(user, ["admin"]);
      const search = new URL(request.url).searchParams;
      const q = String(search.get("q") ?? "").trim();
      const pool = await getPool();
      const sqlRequest = pool.request();
      const where = q
        ? `WHERE is_current = 1 AND (
          itsnumber LIKE @q OR
          JSON_VALUE(extra_json, '$.hof_id') LIKE @q OR
          full_name LIKE @q OR
          CAST(age AS NVARCHAR(30)) LIKE @q OR
          gender LIKE @q OR
          JSON_VALUE(extra_json, '$.jamaat') LIKE @q OR
          JSON_VALUE(extra_json, '$.idara') LIKE @q OR
          JSON_VALUE(extra_json, '$.category') LIKE @q OR
          JSON_VALUE(extra_json, '$.prefix') LIKE @q OR
          JSON_VALUE(extra_json, '$.title') LIKE @q OR
          JSON_VALUE(extra_json, '$.venue_waaz') LIKE @q OR
          phone LIKE @q OR
          email LIKE @q OR
          city LIKE @q OR
          JSON_VALUE(extra_json, '$.local_mehman') LIKE @q OR
          JSON_VALUE(extra_json, '$.arr_place_date') LIKE @q OR
          JSON_VALUE(extra_json, '$.flight_code') LIKE @q OR
          JSON_VALUE(extra_json, '$.whatsapp_link_clicked') LIKE @q OR
          JSON_VALUE(extra_json, '$.daily_trans') LIKE @q OR
          JSON_VALUE(extra_json, '$.acc_arranged_at') LIKE @q OR
          JSON_VALUE(extra_json, '$.acc_zone') LIKE @q OR
          state LIKE @q OR
          country LIKE @q OR
          CONVERT(NVARCHAR(30), effective_from, 126) LIKE @q OR
          CONVERT(NVARCHAR(30), updated_at, 126) LIKE @q
        )`
        : "WHERE is_current = 1";
      if (q) {
        sqlRequest.input("q", sql.NVarChar(255), `%${q}%`);
      }
      const result = await sqlRequest.query(`
        SELECT TOP 500 ${sourceRecordSelect}
        FROM dbo.source_person_current
        ${where}
        ORDER BY itsnumber
      `);
      return json(200, { records: result.recordset });
    } catch (error) {
      return errorResponse(error);
    }
  }
});

app.http("admin-source-records-export", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "manage/source-records/export",
  handler: async (request: HttpRequest) => {
    try {
      const user = requireAuth(request);
      requireRole(user, ["admin"]);
      const search = new URL(request.url).searchParams;
      const q = String(search.get("q") ?? "").trim();
      const pool = await getPool();
      const sqlRequest = pool.request();
      const where = q
        ? `WHERE is_current = 1 AND (
          itsnumber LIKE @q OR
          JSON_VALUE(extra_json, '$.hof_id') LIKE @q OR
          full_name LIKE @q OR
          CAST(age AS NVARCHAR(30)) LIKE @q OR
          gender LIKE @q OR
          JSON_VALUE(extra_json, '$.jamaat') LIKE @q OR
          JSON_VALUE(extra_json, '$.idara') LIKE @q OR
          JSON_VALUE(extra_json, '$.category') LIKE @q OR
          JSON_VALUE(extra_json, '$.prefix') LIKE @q OR
          JSON_VALUE(extra_json, '$.title') LIKE @q OR
          JSON_VALUE(extra_json, '$.venue_waaz') LIKE @q OR
          phone LIKE @q OR
          email LIKE @q OR
          city LIKE @q OR
          JSON_VALUE(extra_json, '$.local_mehman') LIKE @q OR
          JSON_VALUE(extra_json, '$.arr_place_date') LIKE @q OR
          JSON_VALUE(extra_json, '$.flight_code') LIKE @q OR
          JSON_VALUE(extra_json, '$.whatsapp_link_clicked') LIKE @q OR
          JSON_VALUE(extra_json, '$.daily_trans') LIKE @q OR
          JSON_VALUE(extra_json, '$.acc_arranged_at') LIKE @q OR
          JSON_VALUE(extra_json, '$.acc_zone') LIKE @q OR
          state LIKE @q OR
          country LIKE @q OR
          CONVERT(NVARCHAR(30), effective_from, 126) LIKE @q OR
          CONVERT(NVARCHAR(30), updated_at, 126) LIKE @q
        )`
        : "WHERE is_current = 1";
      if (q) {
        sqlRequest.input("q", sql.NVarChar(255), `%${q}%`);
      }
      const result = await sqlRequest.query(`
        SELECT ${sourceRecordSelect}
        FROM dbo.source_person_current
        ${where}
        ORDER BY itsnumber
      `);
      return csvResponse("source-records.csv", toCsv(result.recordset));
    } catch (error) {
      return errorResponse(error);
    }
  }
});

app.http("admin-submissions", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "manage/submissions",
  handler: async (request: HttpRequest) => {
    try {
      const user = requireAuth(request);
      requireRole(user, ["admin"]);
      const search = new URL(request.url).searchParams;
      const q = String(search.get("q") ?? "").trim();
      const pool = await getPool();
      const sqlRequest = pool.request();
      const filters = getFilters(search);
      const whereParts = [applySubmissionFilters(sqlRequest, filters)];
      if (q) {
        sqlRequest.input("q", sql.NVarChar(255), `%${q}%`);
        whereParts.push(`(
          CAST(s.submission_id AS NVARCHAR(30)) LIKE @q OR
          s.itsnumber LIKE @q OR
          s.waaz_value LIKE @q OR
          s.submitted_name LIKE @q OR
          CASE WHEN s.found_in_source = 1 THEN 'found true yes' ELSE 'not found false no' END LIKE @q OR
          s.source_full_name LIKE @q OR
          CAST(s.submitted_by_user_id AS NVARCHAR(30)) LIKE @q OR
          s.submitted_by_gmail LIKE @q OR
          CONVERT(NVARCHAR(30), s.submitted_at, 126) LIKE @q OR
          s.client_request_id LIKE @q OR
          CASE WHEN s.is_late = 1 THEN 'late true yes' ELSE 'on time false no' END LIKE @q OR
          CONVERT(NVARCHAR(30), s.late_evaluated_at, 126) LIKE @q OR
          p.full_name LIKE @q OR
          CAST(p.age AS NVARCHAR(30)) LIKE @q OR
          p.gender LIKE @q OR
          JSON_VALUE(p.extra_json, '$.hof_id') LIKE @q OR
          JSON_VALUE(p.extra_json, '$.jamaat') LIKE @q OR
          JSON_VALUE(p.extra_json, '$.idara') LIKE @q OR
          JSON_VALUE(p.extra_json, '$.category') LIKE @q OR
          JSON_VALUE(p.extra_json, '$.venue_waaz') LIKE @q OR
          p.phone LIKE @q OR
          p.email LIKE @q OR
          p.city LIKE @q OR
          p.state LIKE @q OR
          p.country LIKE @q
        )`);
      }
      const where = whereParts.join(" AND ");
      const result = await sqlRequest.query(`
        SELECT TOP 500 s.*, ${submissionSourceDetailSelect}
        FROM dbo.team_submission s
        LEFT JOIN dbo.source_person_current p ON p.itsnumber = s.itsnumber
        WHERE ${where}
        ORDER BY s.submitted_at DESC
      `);
      return json(200, { submissions: result.recordset });
    } catch (error) {
      return errorResponse(error);
    }
  }
});

app.http("admin-submissions-export", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "manage/submissions/export",
  handler: async (request: HttpRequest) => {
    try {
      const user = requireAuth(request);
      requireRole(user, ["admin"]);
      const search = new URL(request.url).searchParams;
      const q = String(search.get("q") ?? "").trim();
      const pool = await getPool();
      const sqlRequest = pool.request();
      const filters = getFilters(search);
      const whereParts = [applySubmissionFilters(sqlRequest, filters)];
      if (q) {
        sqlRequest.input("q", sql.NVarChar(255), `%${q}%`);
        whereParts.push(`(
          CAST(s.submission_id AS NVARCHAR(30)) LIKE @q OR
          s.itsnumber LIKE @q OR
          s.waaz_value LIKE @q OR
          s.submitted_name LIKE @q OR
          CASE WHEN s.found_in_source = 1 THEN 'found true yes' ELSE 'not found false no' END LIKE @q OR
          s.source_full_name LIKE @q OR
          CAST(s.submitted_by_user_id AS NVARCHAR(30)) LIKE @q OR
          s.submitted_by_gmail LIKE @q OR
          CONVERT(NVARCHAR(30), s.submitted_at, 126) LIKE @q OR
          s.client_request_id LIKE @q OR
          CASE WHEN s.is_late = 1 THEN 'late true yes' ELSE 'on time false no' END LIKE @q OR
          CONVERT(NVARCHAR(30), s.late_evaluated_at, 126) LIKE @q OR
          p.full_name LIKE @q OR
          CAST(p.age AS NVARCHAR(30)) LIKE @q OR
          p.gender LIKE @q OR
          JSON_VALUE(p.extra_json, '$.hof_id') LIKE @q OR
          JSON_VALUE(p.extra_json, '$.jamaat') LIKE @q OR
          JSON_VALUE(p.extra_json, '$.idara') LIKE @q OR
          JSON_VALUE(p.extra_json, '$.category') LIKE @q OR
          JSON_VALUE(p.extra_json, '$.venue_waaz') LIKE @q OR
          p.phone LIKE @q OR
          p.email LIKE @q OR
          p.city LIKE @q OR
          p.state LIKE @q OR
          p.country LIKE @q
        )`);
      }
      const where = whereParts.join(" AND ");
      const result = await sqlRequest.query(`
        SELECT s.*, ${submissionSourceDetailSelect}
        FROM dbo.team_submission s
        LEFT JOIN dbo.source_person_current p ON p.itsnumber = s.itsnumber
        WHERE ${where}
        ORDER BY s.submitted_at DESC
      `);
      return csvResponse("submissions.csv", toCsv(result.recordset));
    } catch (error) {
      return errorResponse(error);
    }
  }
});

app.http("admin-submissions-grouped", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "manage/submissions/grouped-by-its",
  handler: async (request: HttpRequest) => {
    try {
      const user = requireAuth(request);
      requireRole(user, ["admin"]);
      const pool = await getPool();
      const result = await pool.request().query(`
        SELECT s.itsnumber,
               MAX(s.submitted_at) AS latest_submission_at,
               COUNT(*) AS submission_count,
               MAX(COALESCE(s.source_full_name, s.submitted_name)) AS display_name
        FROM dbo.team_submission s
        GROUP BY s.itsnumber
        ORDER BY latest_submission_at DESC
      `);
      return json(200, { groups: result.recordset });
    } catch (error) {
      return errorResponse(error);
    }
  }
});

app.http("admin-users-create", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "manage/users",
  handler: async (request: HttpRequest) => {
    try {
      const user = requireAuth(request);
      requireRole(user, ["admin"]);
      const body = (await request.json()) as CreateUserBody;
      const gmailId = String(body.gmailId ?? "").trim().toLowerCase();
      const displayName = String(body.displayName ?? "").trim() || null;
      const role = body.role;
      const temporaryPassword = String(body.temporaryPassword ?? "");

      if (!gmailId.endsWith("@gmail.com")) {
        return json(400, { error: "A Gmail address is required." });
      }
      if (role !== "admin" && role !== "team") {
        return json(400, { error: "Role must be admin or team." });
      }
      if (temporaryPassword.length < 8) {
        return json(400, { error: "Temporary password must be at least 8 characters." });
      }

      const hash = await bcrypt.hash(temporaryPassword, 12);
      const pool = await getPool();
      const result = await pool
        .request()
        .input("gmail_id", sql.NVarChar(255), gmailId)
        .input("display_name", sql.NVarChar(255), displayName)
        .input("role", sql.NVarChar(20), role)
        .input("temp_password_hash", sql.NVarChar(255), hash)
        .query(`
          INSERT INTO dbo.app_users (gmail_id, display_name, role, temp_password_hash)
          OUTPUT INSERTED.user_id, INSERTED.gmail_id, INSERTED.display_name, INSERTED.role, INSERTED.active
          VALUES (@gmail_id, @display_name, @role, @temp_password_hash)
        `);

      return json(201, { user: result.recordset[0] });
    } catch (error) {
      return errorResponse(error);
    }
  }
});

app.http("admin-import-batches", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "manage/import-batches",
  handler: async (request: HttpRequest) => {
    try {
      const user = requireAuth(request);
      requireRole(user, ["admin"]);
      const pool = await getPool();
      const result = await pool.request().query(`
        SELECT TOP 100 *
        FROM dbo.import_batch
        ORDER BY started_at DESC
      `);
      return json(200, { batches: result.recordset });
    } catch (error) {
      return errorResponse(error);
    }
  }
});

app.http("admin-import-batches-export", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "manage/import-batches/export",
  handler: async (request: HttpRequest) => {
    try {
      const user = requireAuth(request);
      requireRole(user, ["admin"]);
      const pool = await getPool();
      const result = await pool.request().query("SELECT * FROM dbo.import_batch ORDER BY started_at DESC");
      return csvResponse("import-batches.csv", toCsv(result.recordset));
    } catch (error) {
      return errorResponse(error);
    }
  }
});

app.http("admin-import-csv", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "manage/import/csv",
  handler: async (request: HttpRequest) => {
    try {
      const user = requireAuth(request);
      requireRole(user, ["admin"]);
      const body = (await request.json()) as CsvImportBody;
      const csvText = String(body.csvText ?? "");
      if (!csvText.trim()) {
        return json(400, { error: "CSV text is required." });
      }
      const summary = await importCsvText({
        csvText,
        fileName: body.fileName ?? "upload.csv",
        sourceType: "csv",
        startedByGmail: user.gmailId
      });
      return json(200, { summary });
    } catch (error) {
      return errorResponse(error);
    }
  }
});

app.http("admin-import-google-sheet", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "manage/import/google-sheet",
  handler: async (request: HttpRequest) => {
    try {
      const user = requireAuth(request);
      requireRole(user, ["admin"]);
      const body = (await request.json()) as GoogleImportBody;
      const googleSheetId = String(body.googleSheetId ?? "").trim();
      const tabName = String(body.tabName ?? "").trim();
      const headerRow = Number(body.headerRow ?? 1);
      if (!googleSheetId || !tabName) {
        return json(400, { error: "Google Sheet ID and tab name are required." });
      }
      const csvText = await fetchPublicGoogleSheetCsv(googleSheetId, tabName, headerRow);
      const summary = await importCsvText({
        csvText,
        fileName: null,
        sourceType: "google_sheet",
        startedByGmail: user.gmailId,
        googleSheetId,
        googleSheetTab: tabName
      });
      return json(200, { summary });
    } catch (error) {
      return errorResponse(error);
    }
  }
});

app.http("admin-late-cutoff-get", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "manage/settings/late-cutoff",
  handler: async (request: HttpRequest) => {
    try {
      const user = requireAuth(request);
      requireRole(user, ["admin"]);
      const setting = await getLateCutoffSetting();
      return json(200, { setting });
    } catch (error) {
      return errorResponse(error);
    }
  }
});

app.http("admin-late-cutoff-save", {
  methods: ["PUT"],
  authLevel: "anonymous",
  route: "manage/settings/late-cutoff",
  handler: async (request: HttpRequest) => {
    try {
      const user = requireAuth(request);
      requireRole(user, ["admin"]);
      const body = (await request.json()) as LateCutoffBody;
      const setting = settingWithEffectiveDate({
        enabled: Boolean(body.enabled),
        cutoffTime: String(body.cutoffTime ?? ""),
        timezone: String(body.timezone ?? "")
      });

      const errors = validateLateCutoffSetting(setting);
      if (errors.length > 0) {
        return json(400, { error: errors.join("; ") });
      }

      await saveLateCutoffSetting(setting, user.gmailId);
      const rowsRecalculated = await recalculateLateSubmissions(setting);
      return json(200, { setting, rowsRecalculated });
    } catch (error) {
      return errorResponse(error);
    }
  }
});
