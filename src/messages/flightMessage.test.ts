import { describe, it, expect } from "vitest";
import { buildMessage } from "./flightMessage.js";
import type { FlightDeal } from "../core/types.js";

// כמה טיסות לדוגמה שנשתמש בהן בבדיקות
const sampleDeals: FlightDeal[] = [
  { price: 300, departTime: "2026-09-03 08:30", airline: "Blue Bird" }, // בוקר, זול
  { price: 1200, departTime: "2026-09-03 10:00", airline: "Aegean" }, // בוקר, יקר
];

describe("buildMessage", () => {
  it("מכיל את כל פרטי הטיסה בהודעה", () => {
    const msg = buildMessage(sampleDeals[0], "TLV", "KGS");
    expect(msg).toContain("TLV");
    expect(msg).toContain("KGS");
    expect(msg).toContain("Blue Bird");
    expect(msg).toContain("300");
    expect(msg).toContain("2026-09-03 08:30");
  });

  it("מסמן דיל מתחת ליעד לעומת מעל היעד", () => {
    const under = buildMessage(sampleDeals[0], "TLV", "BKK", 2, 500); // 300 <= 500
    expect(under).toContain("נמצאה טיסה טובה");

    const over = buildMessage(sampleDeals[1], "TLV", "BKK", 2, 500); // 1200 > 500
    expect(over).toContain("הזולה ביותר כרגע");
    expect(over).toContain("500");
  });

  it("מציג עצירות, משך וממוצע כשהם קיימים", () => {
    const deal: FlightDeal = {
      price: 900,
      departTime: "2027-09-01 22:10",
      airline: "Aegean",
      stops: 1,
      durationMin: 985, // 16ש 25ד
    };
    const msg = buildMessage(deal, "TLV", "BKK", 2, 1100, 1200);
    expect(msg).toContain("עצירה אחת");
    expect(msg).toContain("16ש 25ד");
    expect(msg).toContain("1200");
    expect(msg).toContain("25%"); // (1200-900)/1200
  });

  it("מציג שקלים ליד כל מחיר כשיש שער", () => {
    const deal = { ...sampleDeals[0], price: 1101 };
    const msg = buildMessage(deal, "TLV", "BKK", 2, 1000, 1200, {
      rate: 3.5,
      date: "2026-12-29",
    });
    expect(msg).toContain("1101 EUR (₪3,854)"); // קבוצה
    expect(msg).toContain("(₪1,927)"); // לאדם: 550.5 * 3.5, לפני העיגול ליורו
    expect(msg).toContain("1000 EUR (₪3,500)"); // יעד
    expect(msg).toContain("1200 EUR (₪4,200)"); // ממוצע
    expect(msg).toContain("1 EUR = 3.50 ₪ (2026-12-29)");
  });

  it("נשאר ביורו בלבד כשאין שער", () => {
    const msg = buildMessage(sampleDeals[1], "TLV", "BKK", 2, 500, 1300);
    expect(msg).toContain("1200 EUR");
    expect(msg).not.toContain("₪");
  });

  it("בלי יעד הכותרת ניטרלית, והטווח הרגיל מופיע כשהוא ידוע", () => {
    const msg = buildMessage(sampleDeals[0], "TLV", "BKK", 2, undefined, undefined, undefined, [1700, 2600]);
    expect(msg).toContain("הזולה ביותר כרגע");
    expect(msg).not.toContain("מעל היעד");
    expect(msg).toContain("1700–2600");
  });

  it("שם חברה לא יכול להכניס עיצוב או קישור להודעה", () => {
    const msg = buildMessage({ ...sampleDeals[0], airline: "<a href='x'>A&B" }, "TLV", "BKK");
    expect(msg).toContain("&lt;a href='x'&gt;A&amp;B");
  });

  it("מציג כל קונקשן מתחת לטיסה שלו, ושום דבר בטיסה ישירה", () => {
    const vienna = { airport: "VIE", name: "Vienna", minutes: 130 };
    const dubai = { airport: "DXB", name: "Dubai", minutes: 60 };
    const deal = { ...sampleDeals[0], returnTime: "2026-09-06 10:00" };
    const msg = buildMessage(
      { ...deal, layovers: [vienna, dubai], returnLayovers: [dubai] },
      "TLV",
      "BKK",
    );
    const [outbound, inbound] = msg.split("🛬");
    expect(outbound).toContain("המתנה: 2ש 10ד ב-Vienna (VIE)");
    expect(outbound).toContain("המתנה: 1ש 0ד ב-Dubai (DXB)");
    expect(inbound.match(/המתנה/g)).toHaveLength(1);
    expect(buildMessage({ ...deal, layovers: [] }, "TLV", "BKK")).not.toContain("המתנה");
  });
});
