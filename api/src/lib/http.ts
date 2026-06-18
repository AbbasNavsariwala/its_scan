import type { HttpRequest, HttpResponseInit } from "@azure/functions";
import jwt from "jsonwebtoken";
import type { AuthUser, Role } from "./types.js";

export type AuthedRequest = HttpRequest & {
  user: AuthUser;
};

export function json(status: number, body: unknown): HttpResponseInit {
  return {
    status,
    jsonBody: body,
    headers: {
      "Content-Type": "application/json"
    }
  };
}

export function csvResponse(fileName: string, csv: string): HttpResponseInit {
  return {
    status: 200,
    body: csv,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${fileName}"`
    }
  };
}

export function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error("JWT_SECRET is not configured.");
  }
  return secret;
}

export function signSession(user: AuthUser) {
  return jwt.sign(
    {
      sub: String(user.userId),
      gmailId: user.gmailId,
      displayName: user.displayName,
      role: user.role
    },
    getJwtSecret(),
    { expiresIn: "12h" }
  );
}

export function requireAuth(request: HttpRequest): AuthUser {
  const header = request.headers.get("authorization") ?? "";
  const appHeader = request.headers.get("x-its-auth") ?? "";
  const token = appHeader || (header.startsWith("Bearer ") ? header.slice(7) : "");

  if (!token) {
    throw Object.assign(new Error("Missing authorization token."), { status: 401 });
  }

  try {
    const payload = jwt.verify(token, getJwtSecret()) as jwt.JwtPayload;
    const role = payload.role;
    if (role !== "admin" && role !== "team") {
      throw new Error("Invalid role.");
    }

    return {
      userId: Number(payload.sub),
      gmailId: String(payload.gmailId),
      displayName: typeof payload.displayName === "string" ? payload.displayName : null,
      role
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown token error";
    console.warn("Authorization token rejected", {
      message,
      hasAuthorizationHeader: Boolean(header),
      hasAppAuthHeader: Boolean(appHeader),
      tokenLength: token.length
    });
    throw Object.assign(new Error(`Invalid or expired authorization token: ${message}`), { status: 401 });
  }
}

export function requireRole(user: AuthUser, roles: Role[]) {
  if (!roles.includes(user.role)) {
    throw Object.assign(new Error("Forbidden."), { status: 403 });
  }
}

export function errorResponse(error: unknown): HttpResponseInit {
  const maybe = error as { message?: string; status?: number };
  const status = maybe.status ?? 500;
  if (status === 500) {
    console.error("Unexpected server error", error);
  }
  return json(status, {
    error: status === 500 ? "Unexpected server error." : maybe.message ?? "Request failed."
  });
}
