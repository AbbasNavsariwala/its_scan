import sql from "mssql";

let poolPromise: Promise<sql.ConnectionPool> | null = null;

export function getPool() {
  if (!process.env.SQL_CONNECTION_STRING) {
    throw new Error("SQL_CONNECTION_STRING is not configured.");
  }

  poolPromise ??= sql.connect(process.env.SQL_CONNECTION_STRING);
  return poolPromise;
}

export { sql };
