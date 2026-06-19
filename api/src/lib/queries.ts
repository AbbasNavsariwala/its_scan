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
  jamaatGroup?: string | null;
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
    jamaatGroup: search.get("jamaatGroup"),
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
    if (filters.gender === "Unknown") {
      where.push("(p.gender IS NULL OR p.gender = '')");
    } else {
      request.input("gender", sql.NVarChar(50), filters.gender);
      where.push("p.gender = @gender");
    }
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
  if (filters.jamaatGroup === "Tampa Mumineen") {
    where.push("UPPER(LTRIM(RTRIM(COALESCE(CASE WHEN ISJSON(p.extra_json) = 1 THEN JSON_VALUE(p.extra_json, '$.jamaat') ELSE NULL END, '')))) LIKE 'TAMPA%'");
  }
  if (filters.jamaatGroup === "Mehmano") {
    where.push("UPPER(LTRIM(RTRIM(COALESCE(CASE WHEN ISJSON(p.extra_json) = 1 THEN JSON_VALUE(p.extra_json, '$.jamaat') ELSE NULL END, '')))) NOT LIKE 'TAMPA%'");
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
  request.input("not_attended_waaz", sql.NVarChar(20), filters.waaz ?? null);
  const includeDetailedBreakdowns = Boolean(filters.waaz);
  const waazChartFilters = { ...filters, waaz: null };
  const waazChartRequest = pool.request();
  const waazChartWhere = applySubmissionFilters(waazChartRequest, waazChartFilters);
  const result = await request.query(`
    SELECT
      (SELECT COUNT(*) FROM dbo.source_person_current WHERE is_current = 1) AS totalSourceRecords,
      (SELECT COUNT(*) FROM dbo.team_submission s LEFT JOIN dbo.source_person_current p ON p.itsnumber = s.itsnumber WHERE ${where}) AS totalSubmissions,
      (SELECT COUNT(DISTINCT s.itsnumber) FROM dbo.team_submission s LEFT JOIN dbo.source_person_current p ON p.itsnumber = s.itsnumber WHERE ${where}) AS uniqueItsSubmitted,
      (SELECT COUNT(*) FROM dbo.team_submission s LEFT JOIN dbo.source_person_current p ON p.itsnumber = s.itsnumber WHERE ${where} AND s.found_in_source = 1) AS foundCount,
      (SELECT COUNT(*) FROM dbo.team_submission s LEFT JOIN dbo.source_person_current p ON p.itsnumber = s.itsnumber WHERE ${where} AND s.found_in_source = 0) AS notFoundCount,
      (SELECT COUNT(*) FROM dbo.team_submission s LEFT JOIN dbo.source_person_current p ON p.itsnumber = s.itsnumber WHERE ${where} AND s.is_late = 1) AS lateCount,
      (SELECT COUNT(*) FROM dbo.team_submission s LEFT JOIN dbo.source_person_current p ON p.itsnumber = s.itsnumber WHERE ${where} AND s.is_late = 0) AS onTimeCount,
      (SELECT COUNT(*)
       FROM dbo.source_person_current p
       WHERE p.is_current = 1
         AND NOT EXISTS (
           SELECT 1
           FROM dbo.team_submission s
           WHERE s.itsnumber = p.itsnumber
             AND (@not_attended_waaz IS NULL OR s.waaz_value = @not_attended_waaz)
         )) AS notAttendedCount;

    SELECT TOP 1 *
    FROM dbo.import_batch
    ORDER BY started_at DESC;

    ${includeDetailedBreakdowns ? `
    SELECT TOP 10 s.*, p.age, p.gender, p.city, p.state, p.country
    FROM dbo.team_submission s
    LEFT JOIN dbo.source_person_current p ON p.itsnumber = s.itsnumber
    WHERE ${where}
    ORDER BY s.submitted_at DESC;

    SELECT COALESCE(NULLIF(p.gender, ''), 'Unknown') AS label, COUNT(*) AS value
    FROM dbo.team_submission s
    LEFT JOIN dbo.source_person_current p ON p.itsnumber = s.itsnumber
    WHERE ${where}
    GROUP BY COALESCE(NULLIF(p.gender, ''), 'Unknown');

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

    SELECT CASE
        WHEN UPPER(LTRIM(RTRIM(COALESCE(CASE WHEN ISJSON(p.extra_json) = 1 THEN JSON_VALUE(p.extra_json, '$.jamaat') ELSE NULL END, '')))) LIKE 'TAMPA%' THEN 'Tampa Mumineen'
        ELSE 'Mehmano'
      END AS label,
      COUNT(*) AS value
    FROM dbo.team_submission s
    LEFT JOIN dbo.source_person_current p ON p.itsnumber = s.itsnumber
    WHERE ${where}
    GROUP BY CASE
        WHEN UPPER(LTRIM(RTRIM(COALESCE(CASE WHEN ISJSON(p.extra_json) = 1 THEN JSON_VALUE(p.extra_json, '$.jamaat') ELSE NULL END, '')))) LIKE 'TAMPA%' THEN 'Tampa Mumineen'
        ELSE 'Mehmano'
      END;
    ` : ""}
  `);

  const waazChart = await waazChartRequest.query(`
    WITH waaz_values AS (
      SELECT *
      FROM (VALUES
        ('2-Waaz', 2),
        ('3-Waaz', 3),
        ('4-Waaz', 4),
        ('5-Waaz', 5),
        ('6-Waaz', 6),
        ('7-Waaz', 7),
        ('8-Waaz', 8),
        ('9-Waaz', 9),
        ('10-Waaz', 10)
      ) AS waaz(label, sort_order)
    ),
    counts AS (
      SELECT s.waaz_value AS label, COUNT(*) AS value
      FROM dbo.team_submission s
      LEFT JOIN dbo.source_person_current p ON p.itsnumber = s.itsnumber
      WHERE ${waazChartWhere}
      GROUP BY s.waaz_value
    )
    SELECT waaz_values.label, COALESCE(counts.value, 0) AS value
    FROM waaz_values
    LEFT JOIN counts ON counts.label = waaz_values.label
    ORDER BY waaz_values.sort_order;
  `);

  const recordsets = result.recordsets as unknown as Array<Record<string, unknown>[]>;

  return {
    cards: recordsets[0][0],
    latestImport: recordsets[1][0] ?? null,
    recentSubmissions: includeDetailedBreakdowns ? recordsets[2] : [],
    waazBreakdown: waazChart.recordset,
    genderBreakdown: includeDetailedBreakdowns ? recordsets[3] : [],
    ageBandBreakdown: includeDetailedBreakdowns ? recordsets[4] : [],
    jamaatBreakdown: includeDetailedBreakdowns ? recordsets[5] : []
  };
}
