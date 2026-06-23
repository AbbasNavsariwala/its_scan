import sql from "mssql";

let poolPromise: Promise<sql.ConnectionPool> | null = null;

function delay(ms: number) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function connectWithRetry(connectionString: string) {
  let lastError: unknown;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      return await sql.connect(connectionString);
    } catch (error) {
      lastError = error;
      if (attempt < 3) {
        await delay(attempt * 1000);
      }
    }
  }
  throw lastError;
}

export function getPool() {
  if (!process.env.SQL_CONNECTION_STRING) {
    throw new Error("SQL_CONNECTION_STRING is not configured.");
  }

  if (!poolPromise) {
    poolPromise = connectWithRetry(process.env.SQL_CONNECTION_STRING).catch((error) => {
      poolPromise = null;
      throw error;
    });
  }
  return poolPromise;
}

export { sql };
