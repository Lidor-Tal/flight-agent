import { describe, it, expect } from "vitest";
import {
  DEFAULT_SETTINGS,
  WatchSettings,
  describeSettings,
  handleCommand,
} from "./commands.js";

const TODAY = "2026-12-30";
const ready: WatchSettings = {
  ...DEFAULT_SETTINGS,
  destination: "BKK",
  departDate: "2027-09-23",
  returnDate: "2027-10-15",
};
const run = (text: string, settings = ready) =>
  handleCommand(text, settings, TODAY);

describe("פקודות שמשנות הגדרות", () => {
  it.each([
    ["/from ATH", { origin: "ATH" }],
    ["/to lca", { destination: "LCA" }],
    ["/to@MyFlightBot LCA", { destination: "LCA" }], // כך זה מגיע מקבוצה
    ["  /TO   LCA ", { destination: "LCA" }],
    ["/dates 2027-05-01 2027-05-08", { departDate: "2027-05-01", returnDate: "2027-05-08" }],
    ["/dates 2026-12-31 2027-01-01", { departDate: "2026-12-31", returnDate: "2027-01-01" }], // ממחר
    ["/dates 2027-11-01 2027-11-25", { departDate: "2027-11-01", returnDate: "2027-11-25" }], // בדיוק 330 יום
    ["/people 1", { adults: 1 }],
    ["/people 9", { adults: 9 }],
    ["/price 1700", { targetPrice: 1700 }],
    ["/stops 0", { maxStops: 0 }],
    ["/stops 2", { maxStops: 2 }],
    ["/duration 60", { maxDurationHours: 60 }],
    ["/duration off", { maxDurationHours: undefined }],
  ])("%s", (text, change) => {
    const before = { ...ready };
    expect(run(text)).toMatchObject({
      type: "update",
      settings: { ...ready, ...change },
    });
    expect(ready).toEqual(before); // ההגדרות המקוריות לא נגעו
  });
});

describe("ערכים לא תקינים לא משנים כלום", () => {
  it.each([
    "/from", "/from TL", "/from TLVX", "/from 123", "/from BKK",
    "/to", "/to תאילנד", "/to TLV", "/to BKK LCA",
    "/dates", "/dates 2027-09-23", "/dates 2027-02-30 2027-03-05",
    "/dates 23-09-2027 15-10-2027", "/dates 2027-13-01 2027-13-05",
    "/dates 2026-12-30 2027-01-05", // היום
    "/dates 2027-05-08 2027-05-08", "/dates 2027-05-08 2027-05-01",
    "/dates 2027-11-01 2027-11-26", // 331 יום
    "/people 0", "/people 10", "/people 1.5", "/people -1",
    "/price", "/price 0", "/price 17.5", "/price 1e3", "/price 9999999",
    "/stops 3", "/stops -1", "/duration 0", "/duration 61", "/duration abc",
  ])("%s", (text) => {
    const result = run(text);
    expect(result.type).toBe("reply");
  });

  it("התשובה לא מצטטת את מה שנכתב", () => {
    for (const text of ["/to <b>x</b>", "<script>", "/price <i>"])
      expect(JSON.stringify(run(text))).not.toContain("<");
  });
});

describe("שאר הפקודות", () => {
  it("/start מעביר את קוד ההזמנה, או כלום", () => {
    expect(run("/start abc123")).toEqual({ type: "join", code: "abc123" });
    expect(run("/start")).toEqual({ type: "join", code: undefined });
  });

  it("/search דורש יעד ותאריכים", () => {
    expect(run("/search")).toEqual({ type: "search" });
    const result = run("/search", DEFAULT_SETTINGS);
    expect(result).toMatchObject({ type: "reply" });
    expect(JSON.stringify(result)).toContain("/dates");
  });

  it("/status", () => {
    expect(run("/status")).toEqual({ type: "status" });
  });

  it("/stop מוחק רק אחרי אישור", () => {
    expect(run("/stop").type).toBe("reply");
    expect(run("/stop no").type).toBe("reply");
    expect(run("/stop yes")).toEqual({ type: "stop" });
  });

  it("/help, פקודה לא מוכרת, טקסט חופשי והודעה ריקה מקבלים את רשימת הפקודות", () => {
    for (const text of ["/help", "/fly", "שלום", ""])
      expect(JSON.stringify(run(text))).toContain("/dates");
  });
});

describe("describeSettings", () => {
  it("מציג מה חסר, ורק כשחסר", () => {
    expect(describeSettings(DEFAULT_SETTINGS)).toContain("חסר");
    expect(describeSettings(ready)).not.toContain("חסר");
  });
});
