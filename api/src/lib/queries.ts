import { getPool, sql } from "./db.js";

export type Filters = {
  waaz?: string | null;
  gender?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  submittedBy?: string | null;
  found?: string | null;
  late?: string | null;
  ageBand?: string | null;
  dateFrom?: string | null;
  dateTo?: string | null;
};

export function getFilters(search: URLSearchParams): Filters {
  return {
    waaz: search.get("waaz"),
    gender: search.get("gender"),
    city: search.get("city"),
    state: search.get("state"),
    country: search.get("country"),
    submittedBy: search.get("submittedBy"),
    found: search.get("found"),
    late: search.get("late"),
    ageBand: search.get("ageBand"),
    dateFrom: search.get("dateFrom"),
    dateTo: search.get("dateTo")
  };
}

export function applySubmissionFilters(request: sql.Request, filters: Filters) {
  const where = ["1 = 1"];
  if (filters.waaz) {
    request.input("waaz", sql.NVarChar(20), filters.waaz);
    where.push("s.waaz_value = @waaz");
  }
  if (filters.gender) {
    request.input("gender", sql.NVarChar(50), filters.gender);
    where.push("p.gender = @gender");
  }
  if (filters.city) {
    request.input("city", sql.NVarChar(100), filters.city);
    where.push("p.city = @city");
  }
  if (filters.state) {
    request.input("state", sql.NVarChar(100), filters.state);
    where.push("p.state = @state");
  }
  if (filters.country) {
    request.input("country", sql.NVarChar(100), filters.country);
    where.push("p.country = @country");
  }
  if (filters.submittedBy) {
    request.input("submitted_by", sql.NVarChar(255), filters.submittedBy);
    where.push("s.submitted_by_gmail = @submitted_by");
  }
  if (filters.found === "true" || filters.found === "false") {
    request.input("found", sql.Bit, filters.found === "true");
    where.push("s.found_in_source = @found");
  }
  if (filters.late === "true" || filters.late === "false") {
    request.input("late", sql.Bit, filters.late === "true");
    where.push("s.is_late = @late");
  }
  if (filters.ageBand) {
    const ageBandWhere = getAgeBandWhere(filters.ageBand);
    if (ageBandWhere) {
      where.push(ageBandWhere);
    }
  }
  if (filters.dateFrom) {
    request.input("date_from", sql.DateTime2, new Date(filters.dateFrom));
    where.push("s.submitted_at >= @date_from");
  }
  if (filters.dateTo) {
    request.input("date_to", sql.DateTime2, new Date(filters.dateTo));
    where.push("s.submitted_at < DATEADD(day, 1, @date_to)");
  }
  return where.join(" AND ");
}

function getAgeBandWhere(ageBand: string) {
  switch (ageBand) {
    case "Unknown":
      return "p.age IS NULL";
    case "0-5":
      return "p.age BETWEEN 0 AND 5";
    case "6-12":
      return "p.age BETWEEN 6 AND 12";
    case "13-17":
      return "p.age BETWEEN 13 AND 17";
    case "18-30":
      return "p.age BETWEEN 18 AND 30";
    case "31-45":
      return "p.age BETWEEN 31 AND 45";
    case "46-60":
      return "p.age BETWEEN 46 AND 60";
    case "61+":
      return "p.age >= 61";
    default:
      return null;
  }
}

export async function getDashboard(filters: Filters) {
  const pool = await getPool();
  const request = pool.request();
  const where = applySubmissionFilters(request, filters);
  const result = await request.query(`
    SELECT
      (SELECT COUNT(*) FROM dbo.source_person_current WHERE is_current = 1) AS totalSourceRecords,
      (SELECT COUNT(*) FROM dbo.team_submission s LEFT JOIN dbo.source_person_current p ON p.itsnumber = s.itsnumber WHERE ${where}) AS totalSubmissions,
      (SELECT COUNT(DISTINCT s.itsnumber) FROM dbo.team_submission s LEFT JOIN dbo.source_person_current p ON p.itsnumber = s.itsnumber WHERE ${where}) AS uniqueItsSubmitted,
      (SELECT COUNT(*) FROM dbo.team_submission s LEFT JOIN dbo.source_person_current p ON p.itsnumber = s.itsnumber WHERE ${where} AND s.found_in_source = 1) AS foundCount,
      (SELECT COUNT(*) FROM dbo.team_submission s LEFT JOIN dbo.source_person_current p ON p.itsnumber = s.itsnumber WHERE ${where} AND s.found_in_source = 0) AS notFoundCount,
      (SELECT COUNT(*) FROM dbo.team_submission s LEFT JOIN dbo.source_person_current p ON p.itsnumber = s.itsnumber WHERE ${where} AND s.is_late = 1) AS lateCount,
      (SELECT COUNT(*) FROM dbo.team_submission s LEFT JOIN dbo.source_person_current p ON p.itsnumber = s.itsnumber WHERE ${where} AND s.is_late = 0) AS onTimeCount;

    SELECT TOP 1 *
    FROM dbo.import_batch
    ORDER BY started_at DESC;

    SELECT TOP 10 s.*, p.age, p.gender, p.city, p.state, p.country
    FROM dbo.team_submission s
    LEFT JOIN dbo.source_person_current p ON p.itsnumber = s.itsnumber
    WHERE ${where}
    ORDER BY s.submitted_at DESC;

    SELECT s.waaz_value AS label, COUNT(*) AS value
    FROM dbo.team_submission s
    LEFT JOIN dbo.source_person_current p ON p.itsnumber = s.itsnumber
    WHERE ${where}
    GROUP BY s.waaz_value
    ORDER BY s.waaz_value;

    SELECT COALESCE(p.gender, 'Unknown') AS label, COUNT(*) AS value
    FROM dbo.team_submission s
    LEFT JOIN dbo.source_person_current p ON p.itsnumber = s.itsnumber
    WHERE ${where}
    GROUP BY COALESCE(p.gender, 'Unknown');

    SELECT COALESCE(p.city, 'Unknown') AS label, COUNT(*) AS value
    FROM dbo.team_submission s
    LEFT JOIN dbo.source_person_current p ON p.itsnumber = s.itsnumber
    WHERE ${where}
    GROUP BY COALESCE(p.city, 'Unknown')
    ORDER BY value DESC;

    SELECT CASE
        WHEN p.age IS NULL THEN 'Unknown'
        WHEN p.age BETWEEN 0 AND 5 THEN '0-5'
        WHEN p.age BETWEEN 6 AND 12 THEN '6-12'
        WHEN p.age BETWEEN 13 AND 17 THEN '13-17'
        WHEN p.age BETWEEN 18 AND 30 THEN '18-30'
        WHEN p.age BETWEEN 31 AND 45 THEN '31-45'
        WHEN p.age BETWEEN 46 AND 60 THEN '46-60'
        ELSE '61+'
      END AS label,
      COUNT(*) AS value
    FROM dbo.team_submission s
    LEFT JOIN dbo.source_person_current p ON p.itsnumber = s.itsnumber
    WHERE ${where}
    GROUP BY CASE
        WHEN p.age IS NULL THEN 'Unknown'
        WHEN p.age BETWEEN 0 AND 5 THEN '0-5'
        WHEN p.age BETWEEN 6 AND 12 THEN '6-12'
        WHEN p.age BETWEEN 13 AND 17 THEN '13-17'
        WHEN p.age BETWEEN 18 AND 30 THEN '18-30'
        WHEN p.age BETWEEN 31 AND 45 THEN '31-45'
        WHEN p.age BETWEEN 46 AND 60 THEN '46-60'
        ELSE '61+'
      END;
  `);

  const recordsets = result.recordsets as unknown as Array<Record<string, unknown>[]>;

  return {
    cards: recordsets[0][0],
    latestImport: recordsets[1][0] ?? null,
    recentSubmissions: recordsets[2],
    waazBreakdown: recordsets[3],
    genderBreakdown: recordsets[4],
    locationBreakdown: recordsets[5],
    ageBandBreakdown: recordsets[6]
  };
}
