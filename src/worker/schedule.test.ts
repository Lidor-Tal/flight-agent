import { describe, it, expect } from "vitest";
import { israelDate, nextScheduled } from "./schedule.js";

const next = (iso: string) =>
  new Date(nextScheduled(Date.parse(iso))).toISOString();

describe("nextScheduled", () => {
  it.each([
    ["2026-12-30T06:59:00Z", "2026-12-30T07:00:00.000Z"], // רביעי, רגע לפני
    ["2026-12-30T07:00:00Z", "2027-01-03T07:00:00.000Z"], // רביעי, בדיוק בזמן → ראשון
    ["2026-12-31T12:00:00Z", "2027-01-03T07:00:00.000Z"],
    ["2027-01-03T08:00:00Z", "2027-01-06T07:00:00.000Z"], // ראשון → רביעי
  ])("%s → %s", (now, expected) => expect(next(now)).toBe(expected));
});

describe("israelDate", () => {
  it("מתחלף בחצות בישראל, לא ב-UTC", () => {
    expect(israelDate(Date.parse("2026-12-30T21:59:00Z"))).toBe("2026-12-30");
    expect(israelDate(Date.parse("2026-12-30T22:00:00Z"))).toBe("2026-12-31");
    expect(israelDate(Date.parse("2027-07-01T21:00:00Z"))).toBe("2027-07-02"); // שעון קיץ
  });
});
