import { getPool, sql } from "./db.js";
import * as XLSX from "xlsx";
import { parseCsv, recordsFromRows } from "./csv.js";
import { normalizePerson, personHash, validatePerson } from "./normalize.js";
import type { ImportSummary, PersonInput } from "./types.js";

const personColumns = [
  "full_name",
  "age",
  "gender",
  "phone",
  "email",
  "city",
  "state",
  "country",
  "extra_json"
] as const;

function findRawAge(record: Record<string, string>) {
  if (record.age) {
    return { key: "age", value: record.age };
  }

  for (const [key, value] of Object.entries(record)) {
    if (key.toLowerCase().includes("age") && String(value ?? "").trim()) {
      return { key, value };
    }
  }

  return null;
}

function addPersonInputs(request: sql.Request, person: PersonInput, rowHash: Buffer) {
  request.input("itsnumber", sql.Char(8), person.itsnumber);
  request.input("full_name", sql.NVarChar(255), person.full_name);
  request.input("age", sql.Int, person.age);
  request.input("gender", sql.NVarChar(50), person.gender);
  request.input("phone", sql.NVarChar(50), person.phone);
  request.input("email", sql.NVarChar(255), person.email);
  request.input("city", sql.NVarChar(100), person.city);
  request.input("state", sql.NVarChar(100), person.state);
  request.input("country", sql.NVarChar(100), person.country);
  request.input("extra_json", sql.NVarChar(sql.MAX), person.extra_json);
  request.input("row_hash", sql.VarBinary(32), rowHash);
  return request;
}

export async function importCsvText(params: {
  csvText: string;
  fileName: string | null;
  sourceType: "csv" | "google_sheet";
  startedByGmail: string;
  googleSheetId?: string | null;
  googleSheetTab?: string | null;
}): Promise<ImportSummary> {
  const records = parseCsv(params.csvText);
  return importRecords({ ...params, records });
}

async function importRecords(params: {
  records: Record<string, string>[];
  fileName: string | null;
  sourceType: "csv" | "google_sheet";
  startedByGmail: string;
  googleSheetId?: string | null;
  googleSheetTab?: string | null;
}): Promise<ImportSummary> {
  const records = params.records;
  const pool = await getPool();
  const batch = await pool
    .request()
    .input("source_type", sql.NVarChar(20), params.sourceType)
    .input("file_name", sql.NVarChar(255), params.fileName)
    .input("google_sheet_id", sql.NVarChar(255), params.googleSheetId ?? null)
    .input("google_sheet_tab", sql.NVarChar(255), params.googleSheetTab ?? null)
    .input("rows_received", sql.Int, records.length)
    .input("started_by_gmail", sql.NVarChar(255), params.startedByGmail)
    .query(`
      INSERT INTO dbo.import_batch
        (source_type, file_name, google_sheet_id, google_sheet_tab, rows_received, started_by_gmail)
      OUTPUT INSERTED.load_batch_id
      VALUES
        (@source_type, @file_name, @google_sheet_id, @google_sheet_tab, @rows_received, @started_by_gmail)
    `);

  const loadBatchId = Number(batch.recordset[0].load_batch_id);
  const summary: ImportSummary = {
    loadBatchId,
    rowsReceived: records.length,
    rowsInserted: 0,
    rowsUpdated: 0,
    rowsUnchanged: 0,
    rowsError: 0,
    errors: []
  };

  for (const [index, record] of records.entries()) {
    const person = normalizePerson(record);
    const rawAge = findRawAge(record);
    if (rawAge && person.age === null) {
      console.warn("Import row age normalized to null", {
        row: index + 2,
        rawAgeKey: rawAge.key,
        rawAge: rawAge.value,
        rawAgeType: typeof rawAge.value,
        columns: Object.keys(record)
      });
    }
    const errors = validatePerson(person);
    if (errors.length > 0) {
      const debugDetails = {
        row: index + 2,
        keys: Object.keys(record),
        rawItsnumber: record.itsnumber ?? null,
        rawItsnumberType: typeof record.itsnumber,
        normalizedItsnumber: person.itsnumber,
        errors
      };
      console.warn("Import row validation failed", debugDetails);

      summary.rowsError += 1;
      summary.errors.push(
        `Row ${index + 2}: ${errors.join("; ")}. Raw itsnumber=${JSON.stringify(record.itsnumber ?? null)}, normalized=${JSON.stringify(person.itsnumber)}, columns=${Object.keys(record).join(", ")}`
      );
      continue;
    }

    const rowHash = personHash(person);
    const tx = new sql.Transaction(pool);
    await tx.begin();

    try {
      const current = await new sql.Request(tx)
        .input("itsnumber", sql.Char(8), person.itsnumber)
        .query("SELECT row_hash FROM dbo.source_person_current WITH (UPDLOCK) WHERE itsnumber = @itsnumber");

      if (current.recordset.length === 0) {
        await insertCurrent(tx, person, rowHash);
        await insertHistory(tx, person, rowHash, loadBatchId);
        summary.rowsInserted += 1;
      } else {
        const existingHash = Buffer.from(current.recordset[0].row_hash);
        if (existingHash.equals(rowHash)) {
          summary.rowsUnchanged += 1;
        } else {
          await closeHistory(tx, person.itsnumber);
          await updateCurrent(tx, person, rowHash);
          await insertHistory(tx, person, rowHash, loadBatchId);
          summary.rowsUpdated += 1;
        }
      }

      await tx.commit();
    } catch (error) {
      await tx.rollback();
      summary.rowsError += 1;
      summary.errors.push(`Row ${index + 2}: ${(error as Error).message}`);
    }
  }

  await pool
    .request()
    .input("load_batch_id", sql.BigInt, loadBatchId)
    .input("rows_inserted", sql.Int, summary.rowsInserted)
    .input("rows_updated", sql.Int, summary.rowsUpdated)
    .input("rows_unchanged", sql.Int, summary.rowsUnchanged)
    .input("rows_error", sql.Int, summary.rowsError)
    .input("status", sql.NVarChar(20), summary.rowsError > 0 ? "completed" : "completed")
    .input("error_message", sql.NVarChar(sql.MAX), summary.errors.length ? summary.errors.join("\n") : null)
    .query(`
      UPDATE dbo.import_batch
      SET rows_inserted = @rows_inserted,
          rows_updated = @rows_updated,
          rows_unchanged = @rows_unchanged,
          rows_error = @rows_error,
          status = @status,
          finished_at = SYSUTCDATETIME(),
          error_message = @error_message
      WHERE load_batch_id = @load_batch_id
    `);

  return summary;
}

async function insertCurrent(tx: sql.Transaction, person: PersonInput, rowHash: Buffer) {
  const request = addPersonInputs(new sql.Request(tx), person, rowHash);
  await request.query(`
    INSERT INTO dbo.source_person_current
      (itsnumber, ${personColumns.join(", ")}, row_hash)
    VALUES
      (@itsnumber, @full_name, @age, @gender, @phone, @email, @city, @state, @country, @extra_json, @row_hash)
  `);
}

async function updateCurrent(tx: sql.Transaction, person: PersonInput, rowHash: Buffer) {
  const request = addPersonInputs(new sql.Request(tx), person, rowHash);
  await request.query(`
    UPDATE dbo.source_person_current
    SET full_name = @full_name,
        age = @age,
        gender = @gender,
        phone = @phone,
        email = @email,
        city = @city,
        state = @state,
        country = @country,
        extra_json = @extra_json,
        row_hash = @row_hash,
        effective_from = SYSUTCDATETIME(),
        effective_to = NULL,
        is_current = 1,
        updated_at = SYSUTCDATETIME()
    WHERE itsnumber = @itsnumber
  `);
}

async function insertHistory(tx: sql.Transaction, person: PersonInput, rowHash: Buffer, loadBatchId: number) {
  const request = addPersonInputs(new sql.Request(tx), person, rowHash);
  request.input("load_batch_id", sql.BigInt, loadBatchId);
  await request.query(`
    INSERT INTO dbo.source_person_history
      (itsnumber, ${personColumns.join(", ")}, row_hash, effective_from, is_current, load_batch_id)
    VALUES
      (@itsnumber, @full_name, @age, @gender, @phone, @email, @city, @state, @country, @extra_json,
       @row_hash, SYSUTCDATETIME(), 1, @load_batch_id)
  `);
}

async function closeHistory(tx: sql.Transaction, itsnumber: string) {
  await new sql.Request(tx)
    .input("itsnumber", sql.Char(8), itsnumber)
    .query(`
      UPDATE dbo.source_person_history
      SET is_current = 0,
          effective_to = SYSUTCDATETIME()
      WHERE itsnumber = @itsnumber
        AND is_current = 1
    `);
}

export async function fetchPublicGoogleSheetCsv(sheetId: string, tabName: string, headerRow: number) {
  const url = new URL(`https://docs.google.com/spreadsheets/d/${encodeURIComponent(sheetId)}/gviz/tq`);
  url.searchParams.set("tqx", "out:csv");
  url.searchParams.set("sheet", tabName);
  url.searchParams.set("headers", String(Math.max(headerRow - 1, 0)));

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error("Could not read Google Sheet. Make sure it is shared for reading or use CSV import.");
  }
  return response.text();
}

export async function importPublicGoogleSheetXlsx(params: {
  googleSheetId: string;
  tabName: string;
  headerRow: number;
  startedByGmail: string;
}) {
  const records = await fetchPublicGoogleSheetXlsxRecords(params.googleSheetId, params.tabName, params.headerRow);
  return importRecords({
    records,
    fileName: null,
    sourceType: "google_sheet",
    startedByGmail: params.startedByGmail,
    googleSheetId: params.googleSheetId,
    googleSheetTab: params.tabName
  });
}

async function fetchPublicGoogleSheetXlsxRecords(sheetId: string, tabName: string, headerRow: number) {
  const url = new URL(`https://docs.google.com/spreadsheets/d/${encodeURIComponent(sheetId)}/export`);
  url.searchParams.set("format", "xlsx");

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error("Could not read Google Sheet as XLSX. Make sure it is shared for reading or use CSV import.");
  }

  const workbook = XLSX.read(Buffer.from(await response.arrayBuffer()), {
    cellDates: false,
    type: "buffer"
  });
  const worksheetName = findWorksheetName(workbook.SheetNames, tabName);
  const worksheet = workbook.Sheets[worksheetName];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
    blankrows: false,
    defval: "",
    header: 1,
    raw: false
  });
  const headerIndex = Math.max(headerRow - 1, 0);
  const selectedRows = rows.slice(headerIndex).map((row) => row.map((cell) => String(cell ?? "")));
  return recordsFromRows(selectedRows);
}

function findWorksheetName(sheetNames: string[], tabName: string) {
  const exact = sheetNames.find((name) => name === tabName);
  if (exact) {
    return exact;
  }

  const normalizedTabName = tabName.trim().toLowerCase();
  const caseInsensitive = sheetNames.find((name) => name.trim().toLowerCase() === normalizedTabName);
  if (caseInsensitive) {
    return caseInsensitive;
  }

  throw new Error(`Google Sheet tab "${tabName}" was not found. Available tabs: ${sheetNames.join(", ")}`);
}
