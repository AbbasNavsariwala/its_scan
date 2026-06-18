import { readFileSync } from "node:fs";
import sql from "mssql";

const [database = "master", inlineSql] = process.argv.slice(2);
const sqlText = inlineSql ?? readFileSync(0, "utf8");

const password = process.env.SQL_PASSWORD ?? "ItsScan_dev_2026!";

const pool = new sql.ConnectionPool({
  server: "localhost",
  port: 1433,
  database,
  user: "sa",
  password,
  options: {
    encrypt: true,
    trustServerCertificate: true
  }
});

try {
  await pool.connect();
  const result = await pool.request().batch(sqlText);
  const rows = result.recordsets?.flat?.() ?? result.recordset ?? [];
  if (rows.length > 0) {
    console.log(JSON.stringify(rows, null, 2));
  }
} finally {
  await pool.close();
}
