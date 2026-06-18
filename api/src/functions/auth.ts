import { app, type HttpRequest, type InvocationContext } from "@azure/functions";
import bcrypt from "bcryptjs";
import { getPool, sql } from "../lib/db.js";
import { errorResponse, json, requireAuth, signSession } from "../lib/http.js";
import type { AuthUser } from "../lib/types.js";

type LoginBody = {
  gmailId?: string;
  password?: string;
};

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
