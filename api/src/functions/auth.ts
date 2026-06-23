import { app, type HttpRequest, type InvocationContext } from "@azure/functions";
import bcrypt from "bcryptjs";
import { getPool, sql } from "../lib/db.js";
import { errorResponse, json, requireAuth, signSession } from "../lib/http.js";
import type { AuthUser } from "../lib/types.js";

type LoginBody = {
  gmailId?: string;
  password?: string;
};

type ChangePasswordBody = {
  currentPassword?: string;
  newPassword?: string;
};

app.http("auth-warmup", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "auth/warmup",
  handler: async (_request: HttpRequest, context: InvocationContext) => {
    const startedAt = Date.now();
    try {
      const pool = await getPool();
      await pool.request().query("SELECT 1 AS ready");
      context.log(`Login services ready in ${Date.now() - startedAt}ms`);
      return json(200, { ready: true });
    } catch (error) {
      context.error("Login warmup failed", error);
      return json(503, { error: "Database connection is not ready. Please retry in a moment." });
    }
  }
});

app.http("auth-login", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "auth/login",
  handler: async (request: HttpRequest, _context: InvocationContext) => {
    try {
      const body = (await request.json()) as LoginBody;
      const gmailId = String(body.gmailId ?? "").trim().toLowerCase();
      const password = String(body.password ?? "");

      if (!gmailId || !password) {
        return json(400, { error: "Gmail ID and password are required." });
      }

      const pool = await getPool();
      const result = await pool
        .request()
        .input("gmail_id", sql.NVarChar(255), gmailId)
        .query(`
          SELECT user_id, gmail_id, display_name, role, temp_password_hash, active
          FROM dbo.app_users
          WHERE gmail_id = @gmail_id
        `);

      const row = result.recordset[0];
      if (!row || !row.active) {
        return json(401, { error: "Invalid credentials." });
      }

      const passwordOk = await bcrypt.compare(password, row.temp_password_hash);
      if (!passwordOk) {
        return json(401, { error: "Invalid credentials." });
      }

      const user: AuthUser = {
        userId: row.user_id,
        gmailId: row.gmail_id,
        displayName: row.display_name,
        role: row.role
      };

      return json(200, { token: signSession(user), user });
    } catch (error) {
      return errorResponse(error);
    }
  }
});

app.http("auth-me", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "auth/me",
  handler: async (request: HttpRequest) => {
    try {
      const user = requireAuth(request);
      return json(200, { user });
    } catch (error) {
      return errorResponse(error);
    }
  }
});

app.http("auth-change-password", {
  methods: ["PUT"],
  authLevel: "anonymous",
  route: "auth/password",
  handler: async (request: HttpRequest) => {
    try {
      const user = requireAuth(request);
      const body = (await request.json()) as ChangePasswordBody;
      const currentPassword = String(body.currentPassword ?? "");
      const newPassword = String(body.newPassword ?? "");

      if (!currentPassword || !newPassword) {
        return json(400, { error: "Current password and new password are required." });
      }
      if (newPassword.length < 8) {
        return json(400, { error: "New password must be at least 8 characters." });
      }

      const pool = await getPool();
      const result = await pool
        .request()
        .input("user_id", sql.Int, user.userId)
        .query("SELECT temp_password_hash FROM dbo.app_users WHERE user_id = @user_id AND active = 1");

      const row = result.recordset[0];
      if (!row) {
        return json(401, { error: "Invalid session." });
      }

      const passwordOk = await bcrypt.compare(currentPassword, row.temp_password_hash);
      if (!passwordOk) {
        return json(400, { error: "Current password is incorrect." });
      }

      const hash = await bcrypt.hash(newPassword, 12);
      await pool
        .request()
        .input("user_id", sql.Int, user.userId)
        .input("temp_password_hash", sql.NVarChar(255), hash)
        .query(`
          UPDATE dbo.app_users
          SET temp_password_hash = @temp_password_hash,
              updated_at = SYSUTCDATETIME()
          WHERE user_id = @user_id
        `);

      return json(200, { ok: true });
    } catch (error) {
      return errorResponse(error);
    }
  }
});

app.http("auth-logout", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "auth/logout",
  handler: async (request: HttpRequest) => {
    try {
      requireAuth(request);
      return json(200, { ok: true });
    } catch (error) {
      return errorResponse(error);
    }
  }
});
