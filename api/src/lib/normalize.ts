import crypto from "node:crypto";
import type { PersonInput } from "./types.js";

const knownColumns = new Set([
  "itsnumber",
  "full_name",
  "age",
  "gender",
  "phone",
  "email",
  "city",
  "state",
  "country"
]);

function blankToNull(value: unknown) {
  const trimmed = String(value ?? "").trim();
  return trimmed === "" ? null : trimmed;
}

function normalizeItsNumber(value: unknown) {
  const raw = String(value ?? "").trim();
  const withoutSeparators = raw.replaceAll(/[,\s-]/g, "");

  if (/^\d+(\.0+)?$/.test(withoutSeparators)) {
    return withoutSeparators.replace(/\.0+$/, "");
  }

  if (/^\d+(\.\d+)?e\+?\d+$/i.test(withoutSeparators)) {
    const numeric = Number(withoutSeparators);
    if (Number.isSafeInteger(numeric)) {
      return numeric.toFixed(0);
    }
  }

  return withoutSeparators;
}

function normalizeAge(value: unknown) {
  const raw = String(value ?? "")
    .replaceAll(/\u00a0/g, " ")
    .trim();

  if (!raw) {
    return null;
  }

  const withoutCommas = raw.replaceAll(",", "");
  const direct = Number(withoutCommas);
  if (Number.isFinite(direct)) {
    return Math.trunc(direct);
  }

  const match = withoutCommas.match(/\d+(\.\d+)?/);
  if (!match) {
    return null;
  }

  const parsed = Number(match[0]);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : null;
}

function getAgeValue(record: Record<string, string>) {
  const direct = blankToNull(record.age);
  if (direct !== null) {
    return direct;
  }

  for (const [key, value] of Object.entries(record)) {
    const compactKey = key.toLowerCase().replaceAll(/[^a-z0-9]+/g, "_");
    const compactValue = blankToNull(value);
    if (compactValue !== null && compactKey.includes("age")) {
      return compactValue;
    }
  }

  const blankHeaderValue = blankToNull(record[""]);
  if (blankHeaderValue !== null) {
    const possibleAge = normalizeAge(blankHeaderValue);
    if (possibleAge !== null && possibleAge >= 0 && possibleAge <= 130) {
      return blankHeaderValue;
    }
  }

  return null;
}

export function normalizePerson(record: Record<string, string>): PersonInput {
  const extra: Record<string, string> = {};
  for (const [key, value] of Object.entries(record)) {
    if (!knownColumns.has(key)) {
      const normalized = blankToNull(value);
      if (normalized !== null) {
        extra[key] = normalized;
      }
    }
  }

  const age = normalizeAge(getAgeValue(record));

  return {
    itsnumber: normalizeItsNumber(record.itsnumber),
    full_name: blankToNull(record.full_name),
    age: Number.isFinite(age) ? age : null,
    gender: blankToNull(record.gender),
    phone: blankToNull(record.phone),
    email: blankToNull(record.email),
    city: blankToNull(record.city),
    state: blankToNull(record.state),
    country: blankToNull(record.country),
    extra_json: Object.keys(extra).length > 0 ? JSON.stringify(extra) : null
  };
}

export function validatePerson(person: PersonInput) {
  const errors: string[] = [];
  if (!/^\d{8}$/.test(person.itsnumber)) {
    errors.push("itsnumber must be exactly 8 digits");
  }
  if (person.age !== null && (person.age < 0 || person.age > 130)) {
    errors.push("age must be between 0 and 130");
  }
  return errors;
}

export function personHash(person: PersonInput) {
  const business = {
    full_name: person.full_name,
    age: person.age,
    gender: person.gender,
    phone: person.phone,
    email: person.email,
    city: person.city,
    state: person.state,
    country: person.country,
    extra_json: person.extra_json
  };
  return crypto.createHash("sha256").update(JSON.stringify(business)).digest();
}
