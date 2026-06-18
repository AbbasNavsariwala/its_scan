const headerAliases: Record<string, string> = {
  its: "itsnumber",
  itsno: "itsnumber",
  itsnum: "itsnumber",
  itsnumber: "itsnumber",
  its_number: "itsnumber",
  its_no: "itsnumber",
  its_num: "itsnumber",
  mumin_id: "itsnumber",
  muminid: "itsnumber",
  full_name: "full_name",
  fullname: "full_name",
  name: "full_name",
  age: "age",
  gender: "gender",
  phone: "phone",
  phone_number: "phone",
  phonenumber: "phone",
  mobile: "phone",
  email: "email",
  email_address: "email",
  emailaddress: "email",
  city: "city",
  state: "state",
  country: "country"
};

function normalizeHeader(header: string) {
  const compact = header
    .trim()
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, "_")
    .replaceAll(/^_+|_+$/g, "");
  const noSeparator = compact.replaceAll("_", "");
  return headerAliases[compact] ?? headerAliases[noSeparator] ?? compact;
}

function normalizeHeaders(headersRaw: string[]) {
  const headers = headersRaw.map(normalizeHeader);
  if (!headers.includes("itsnumber") && headers[0] === "") {
    headers[0] = "itsnumber";
  }

  for (let index = 0; index < headers.length; index += 1) {
    if (
      headers[index] === "" &&
      headers[index - 1] === "gender" &&
      headers[index + 1] === "jamaat"
    ) {
      headers[index] = "age";
    }
  }

  return headers;
}

export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let field = "";
  let row: string[] = [];
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const next = text[index + 1];

    if (quoted) {
      if (char === "\"" && next === "\"") {
        field += "\"";
        index += 1;
      } else if (char === "\"") {
        quoted = false;
      } else {
        field += char;
      }
      continue;
    }

    if (char === "\"") {
      quoted = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field);
      rows.push(row);
      field = "";
      row = [];
    } else if (char !== "\r") {
      field += char;
    }
  }

  row.push(field);
  rows.push(row);

  return recordsFromRows(rows);
}

export function recordsFromRows(rows: string[][]): Record<string, string>[] {
  const [headersRaw, ...dataRows] = rows.filter((candidate) => candidate.some((cell) => cell.trim()));
  if (!headersRaw) {
    return [];
  }

  const headers = normalizeHeaders(headersRaw);
  return dataRows.map((cells) => {
    const record: Record<string, string> = {};
    headers.forEach((header, index) => {
      record[header] = cells[index] ?? "";
    });
    return record;
  });
}

export function toCsv(rows: Record<string, unknown>[]) {
  if (rows.length === 0) {
    return "";
  }

  const headers = Object.keys(rows[0]);
  const lines = [headers.join(",")];

  for (const row of rows) {
    lines.push(
      headers
        .map((header) => {
          const value = row[header] ?? "";
          const text = String(value);
          if (/[",\n\r]/.test(text)) {
            return `"${text.replaceAll("\"", "\"\"")}"`;
          }
          return text;
        })
        .join(",")
    );
  }

  return `${lines.join("\n")}\n`;
}
