export type Role = "admin" | "team";

export type AuthUser = {
  userId: number;
  gmailId: string;
  displayName: string | null;
  role: Role;
};

export type PersonInput = {
  itsnumber: string;
  full_name: string | null;
  age: number | null;
  gender: string | null;
  phone: string | null;
  email: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  extra_json: string | null;
};

export type ImportSummary = {
  loadBatchId: number;
  rowsReceived: number;
  rowsInserted: number;
  rowsUpdated: number;
  rowsUnchanged: number;
  rowsError: number;
  errors: string[];
};

export const waazValues = [
  "2-Waaz",
  "3-Waaz",
  "4-Waaz",
  "5-Waaz",
  "6-Waaz",
  "7-Waaz",
  "8-Waaz",
  "9-Waaz",
  "10-Waaz"
] as const;

export type WaazValue = (typeof waazValues)[number];
