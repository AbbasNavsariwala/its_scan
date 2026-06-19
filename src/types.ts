export type Role = "admin" | "team";

export type AuthUser = {
  userId: number;
  gmailId: string;
  displayName: string | null;
  role: Role;
};

export type Session = {
  token: string;
  user: AuthUser;
};

export type ChartPoint = {
  label: string;
  value: number;
};

export type Dashboard = {
  cards: {
    totalSourceRecords: number;
    totalSubmissions: number;
    uniqueItsSubmitted: number;
    foundCount: number;
    notFoundCount: number;
    lateCount: number;
    onTimeCount: number;
    notAttendedCount?: number;
  };
  latestImport: Record<string, unknown> | null;
  recentSubmissions: Record<string, unknown>[];
  waazBreakdown: ChartPoint[];
  genderBreakdown: ChartPoint[];
  ageBandBreakdown: ChartPoint[];
  jamaatBreakdown: ChartPoint[];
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
