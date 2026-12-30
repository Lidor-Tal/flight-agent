import { describe, it, expect } from "vitest";
import { filterDeals, pickCheapestOffer } from "./filters.js";
import type { FlightDeal } from "./types.js";

// כמה טיסות לדוגמה שנשתמש בהן בבדיקות
const sampleDeals: FlightDeal[] = [
  { price: 300, departTime: "2026-09-03 08:30", airline: "Blue Bird" }, // בוקר, זול
  { price: 1200, departTime: "2026-09-03 10:00", airline: "Aegean" }, // בוקר, יקר
  { price: 250, departTime: "2026-09-03 20:00", airline: "Arkia" }, // ערב, זול
];

describe("filterDeals", () => {
  it("מחזיר רק טיסות בתוך חלון השעות", () => {
    // חלון 7-12 בבוקר -> אמורות לעבור 2 הטיסות של הבוקר בלבד
    const result = filterDeals(sampleDeals, {
      fromHour: 7,
      toHour: 12,
      maxPrice: 9999,
    });
    expect(result).toHaveLength(2);
    expect(result.map((d) => d.airline)).toEqual(["Blue Bird", "Aegean"]);
  });

  it("מסנן החוצה טיסות מעל המחיר המקסימלי", () => {
    // מחיר מקסימלי 500 -> הטיסה של 1200 (Aegean) צריכה ליפול
    const result = filterDeals(sampleDeals, {
      fromHour: 0,
      toHour: 23,
      maxPrice: 500,
    });
    expect(result).toHaveLength(2);
    expect(result.every((d) => d.price <= 500)).toBe(true);
  });

  it("משלב גם שעה וגם מחיר יחד", () => {
    // בוקר (7-12) + מתחת ל-500 -> רק Blue Bird (300)
    const result = filterDeals(sampleDeals, {
      fromHour: 7,
      toHour: 12,
      maxPrice: 500,
    });
    expect(result).toHaveLength(1);
    expect(result[0].airline).toBe("Blue Bird");
  });

  it("מסנן לפי מספר עצירות כשהוגדר", () => {
    const deals: FlightDeal[] = [
      { price: 400, departTime: "2026-09-03 08:00", airline: "A", stops: 0 },
      { price: 300, departTime: "2026-09-03 09:00", airline: "B", stops: 1 },
      { price: 200, departTime: "2026-09-03 10:00", airline: "C", stops: 2 },
    ];
    const result = filterDeals(deals, {
      fromHour: 0,
      toHour: 23,
      maxPrice: 9999,
      maxStops: 1,
    });
    expect(result.map((d) => d.airline)).toEqual(["A", "B"]);
  });

  it("מסנן לפי משך הטיסה כשהוגדר", () => {
    const deals: FlightDeal[] = [
      {
        price: 200,
        departTime: "2026-09-03 08:00",
        airline: "ארוכה",
        durationMin: 1800, // 30 שעות
      },
      {
        price: 500,
        departTime: "2026-09-03 09:00",
        airline: "סבירה",
        durationMin: 960, // 16 שעות
      },
    ];
    const result = filterDeals(deals, {
      fromHour: 0,
      toHour: 23,
      maxPrice: 9999,
      maxDurationMin: 18 * 60,
    });
    expect(result.map((d) => d.airline)).toEqual(["סבירה"]);
  });

  it("לא מסנן טיסות בלי נתוני עצירות/משך", () => {
    // sampleDeals חסרות stops ו-durationMin -> חייבות לעבור, לא להיעלם בשקט
    const result = filterDeals(sampleDeals, {
      fromHour: 0,
      toHour: 23,
      maxPrice: 9999,
      maxStops: 0,
      maxDurationMin: 60,
    });
    expect(result).toHaveLength(3);
  });

  it("מחזיר רשימה ריקה כשאין התאמה", () => {
    const result = filterDeals(sampleDeals, {
      fromHour: 3,
      toHour: 5, // אין טיסות בשעות האלה
      maxPrice: 9999,
    });
    expect(result).toEqual([]);
  });
});

describe("pickCheapestOffer", () => {
  it("בוחר את הזולה ולא את הראשונה, ומתעלם מהצעה בלי מחיר", () => {
    const offers = [{ id: "a" }, { id: "b", price: 900 }, { id: "c", price: 700 }];
    expect(pickCheapestOffer(offers)?.id).toBe("c");
    expect(pickCheapestOffer([])).toBeUndefined();
  });
});
