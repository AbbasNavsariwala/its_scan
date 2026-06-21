import { app, type HttpRequest } from "@azure/functions";
import { getPool, sql } from "../lib/db.js";
import { errorResponse, json, requireAuth, requireRole } from "../lib/http.js";
import { getLateCutoffSetting, isSubmissionLate } from "../lib/lateCutoff.js";
import { getOcrScannerSetting } from "../lib/featureSettings.js";
import { waazValues, type WaazValue } from "../lib/types.js";

type SubmitBody = {
  waazValue?: WaazValue;
  itsnumber?: string;
  submittedName?: string;
  clientRequestId?: string;
};

app.http("team-ocr-scanner-setting", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "team/settings/ocr-scanner",
  handler: async (request: HttpRequest) => {
    try {
      const user = requireAuth(request);
      requireRole(user, ["admin", "team"]);
      return json(200, { setting: await getOcrScannerSetting() });
    } catch (error) {
      return errorResponse(error);
    }
  }
});

app.http("team-search-its", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "team/search-its",
  handler: async (request: HttpRequest) => {
    try {
      const user = requireAuth(request);
      requireRole(user, ["admin", "team"]);

      const prefix = String(new URL(request.url).searchParams.get("prefix") ?? "").replace(/\D/g, "").slice(0, 8);
      if (prefix.length < 2) {
        return json(200, { results: [] });
      }

      const pool = await getPool();
      const results = await pool
        .request()
        .input("prefix", sql.VarChar(8), `${prefix}%`)
        .query(`
          WITH named_non_source AS (
            SELECT itsnumber, MAX(NULLIF(LTRIM(RTRIM(submitted_name)), '')) AS full_name
            FROM dbo.team_submission
            WHERE found_in_source = 0
              AND itsnumber LIKE @prefix
              AND NULLIF(LTRIM(RTRIM(submitted_name)), '') IS NOT NULL
              AND LOWER(LTRIM(RTRIM(submitted_name))) <> 'mehman'
              AND LTRIM(RTRIM(submitted_name)) LIKE '% %'
            GROUP BY itsnumber
          )
          SELECT TOP 10 itsnumber, full_name
          FROM (
            SELECT itsnumber, full_name, 0 AS source_order
            FROM dbo.source_person_current
            WHERE is_current = 1
              AND itsnumber LIKE @prefix
            UNION ALL
            SELECT n.itsnumber, n.full_name, 1 AS source_order
            FROM named_non_source n
            WHERE NOT EXISTS (
              SELECT 1
              FROM dbo.source_person_current p
              WHERE p.itsnumber = n.itsnumber
                AND p.is_current = 1
            )
          ) matches
          ORDER BY itsnumber
        `);

      return json(200, { results: results.recordset });
    } catch (error) {
      return errorResponse(error);
    }
  }
});

app.http("team-directory", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "team/directory",
  handler: async (request: HttpRequest) => {
    try {
      const user = requireAuth(request);
      requireRole(user, ["admin", "team"]);

      const pool = await getPool();
      const result = await pool.request().query(`
        WITH named_non_source AS (
          SELECT itsnumber, MAX(NULLIF(LTRIM(RTRIM(submitted_name)), '')) AS full_name
          FROM dbo.team_submission
          WHERE found_in_source = 0
            AND NULLIF(LTRIM(RTRIM(submitted_name)), '') IS NOT NULL
            AND LOWER(LTRIM(RTRIM(submitted_name))) <> 'mehman'
            AND LTRIM(RTRIM(submitted_name)) LIKE '% %'
          GROUP BY itsnumber
        )
        SELECT itsnumber, full_name
        FROM (
          SELECT itsnumber, full_name
          FROM dbo.source_person_current
          WHERE is_current = 1
          UNION ALL
          SELECT n.itsnumber, n.full_name
          FROM named_non_source n
          WHERE NOT EXISTS (
            SELECT 1
            FROM dbo.source_person_current p
            WHERE p.itsnumber = n.itsnumber
              AND p.is_current = 1
          )
        ) directory
        ORDER BY itsnumber
      `);

      return json(200, {
        records: result.recordset,
        generatedAt: new Date().toISOString()
      });
    } catch (error) {
      return errorResponse(error);
    }
  }
});

app.http("team-submit", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "team/submit",
  handler: async (request: HttpRequest) => {
    try {
      const user = requireAuth(request);
      requireRole(user, ["admin", "team"]);

      const body = (await request.json()) as SubmitBody;
      const waazValue = body.waazValue;
      const itsnumber = String(body.itsnumber ?? "").replace(/\D/g, "").slice(0, 8);
      const submittedName = String(body.submittedName ?? "").trim() || "Mehman";
      const clientRequestId = String(body.clientRequestId ?? "").trim() || null;

      if (!waazValue || !waazValues.includes(waazValue)) {
        return json(400, { error: "Valid Waaz value is required." });
      }
      if (!/^\d{8}$/.test(itsnumber)) {
        return json(400, { error: "ITS number must be exactly 8 digits." });
      }

      const pool = await getPool();
      if (clientRequestId) {
        const existing = await pool
          .request()
          .input("client_request_id", sql.NVarChar(100), clientRequestId)
          .query("SELECT TOP 1 * FROM dbo.team_submission WHERE client_request_id = @client_request_id");

        if (existing.recordset[0]) {
          return json(200, { submission: existing.recordset[0], duplicate: true });
        }
      }

      const duplicate = await pool
        .request()
        .input("itsnumber", sql.Char(8), itsnumber)
        .input("waaz_value", sql.NVarChar(20), waazValue)
        .query(`
          SELECT TOP 1 submission_id, itsnumber, waaz_value, submitted_by_gmail, submitted_at
          FROM dbo.team_submission
          WHERE itsnumber = @itsnumber
            AND waaz_value = @waaz_value
          ORDER BY submitted_at ASC
        `);

      if (duplicate.recordset[0]) {
        return json(409, {
          error: `This ITS number was already submitted for ${waazValue}.`,
          duplicate: duplicate.recordset[0]
        });
      }

      const source = await pool
        .request()
        .input("itsnumber", sql.Char(8), itsnumber)
        .query(`
          SELECT full_name
          FROM dbo.source_person_current
          WHERE itsnumber = @itsnumber
            AND is_current = 1
        `);

      const sourceFullName = source.recordset[0]?.full_name ?? null;
      const foundInSource = sourceFullName !== null;
      const submittedAt = new Date();
      const lateSetting = await getLateCutoffSetting();
      const isLate = isSubmissionLate(submittedAt, lateSetting);

      const inserted = await pool
        .request()
        .input("itsnumber", sql.Char(8), itsnumber)
        .input("waaz_value", sql.NVarChar(20), waazValue)
        .input("submitted_name", sql.NVarChar(255), foundInSource ? null : submittedName)
        .input("found_in_source", sql.Bit, foundInSource)
        .input("source_full_name", sql.NVarChar(255), sourceFullName)
        .input("submitted_by_user_id", sql.Int, user.userId)
        .input("submitted_by_gmail", sql.NVarChar(255), user.gmailId)
        .input("client_request_id", sql.NVarChar(100), clientRequestId)
        .input("submitted_at", sql.DateTime2, submittedAt)
        .input("is_late", sql.Bit, isLate)
        .query(`
          INSERT INTO dbo.team_submission
            (itsnumber, waaz_value, submitted_name, found_in_source, source_full_name,
             submitted_by_user_id, submitted_by_gmail, client_request_id, submitted_at,
             is_late, late_evaluated_at)
          OUTPUT INSERTED.*
          VALUES
            (@itsnumber, @waaz_value, @submitted_name, @found_in_source, @source_full_name,
             @submitted_by_user_id, @submitted_by_gmail, @client_request_id, @submitted_at,
             @is_late, SYSUTCDATETIME())
        `);

      return json(201, { submission: inserted.recordset[0] });
    } catch (error) {
      return errorResponse(error);
    }
  }
});

app.http("team-my-submissions", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "team/my-submissions",
  handler: async (request: HttpRequest) => {
    try {
      const user = requireAuth(request);
      requireRole(user, ["admin", "team"]);
      const pool = await getPool();
      const results = await pool
        .request()
        .input("gmail", sql.NVarChar(255), user.gmailId)
        .query(`
          SELECT TOP 100 *
          FROM dbo.team_submission
          WHERE submitted_by_gmail = @gmail
          ORDER BY submitted_at DESC
        `);

      return json(200, { submissions: results.recordset });
    } catch (error) {
      return errorResponse(error);
    }
  }
});
