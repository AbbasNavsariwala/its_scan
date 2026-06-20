import sql from "mssql";

let poolPromise: Promise<sql.ConnectionPool> | null = null;

export function getPool() {
  if (!process.env.SQL_CONNECTION_STRING) {
    throw new Error("SQL_CONNECTION_STRING is not configured.");
  }

  if (!poolPromise) {
    poolPromise = sql.connect(process.env.SQL_CONNECTION_STRING).catch((error) => {
      poolPromise = null;
      throw error;
    });
  }
  return poolPromise;
}

export { sql };
