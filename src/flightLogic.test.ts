// ============================================================
//  flightLogic.test.ts — בדיקות יחידה ללוגיקה של הסוכן
// ============================================================
// מריצים עם: npm test
// אף בדיקה כאן לא פונה לרשת אמיתית — אפס קריאות API, אפס עלות.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  filterDeals,
  buildMessage,
  fetchIlsRate,
  pickCheapestOffer,
  sendTelegram,
  FlightDeal,
} from "./flightLogic.js";

// כמה טיסות לדוגמה שנשתמש בהן בבדיקות
const sampleDeals: FlightDeal[] = [
  { price: 300, departTime: "2026-09-03 08:30", airline: "Blue Bird" }, // בוקר, זול
  { price: 1200, departTime: "2026-09-03 10:00", airline: "Aegean" }, // בוקר, יקר
  { price: 250, departTime: "2026-09-03 20:00", airline: "Arkia" }, // ערב, זול
];

// ============================================================
//  קבוצת בדיקות 1: filterDeals (סינון לפי שעה + מחיר)
// ============================================================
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

// ============================================================
//  קבוצת בדיקות 2: buildMessage (בניית טקסט ההודעה)
// ============================================================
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
});

// ============================================================
//  קבוצת בדיקות 3: fetchIlsRate (עם fetch מזויף!)
// ============================================================
describe("fetchIlsRate", () => {
  beforeEach(() => {
    global.fetch = vi.fn();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("מחזיר את השער והתאריך", async () => {
    (global.fetch as any).mockResolvedValue({
      ok: true,
      json: async () => ({ date: "2026-12-29", rates: { ILS: 3.5393 } }),
    });
    expect(await fetchIlsRate()).toEqual({ rate: 3.5393, date: "2026-12-29" });
  });

  it("מחזיר undefined בכל כישלון, בלי לזרוק", async () => {
    (global.fetch as any).mockRejectedValueOnce(new Error("network"));
    expect(await fetchIlsRate()).toBeUndefined();

    (global.fetch as any).mockResolvedValueOnce({ ok: false, status: 500 });
    expect(await fetchIlsRate()).toBeUndefined();

    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ rates: {} }),
    });
    expect(await fetchIlsRate()).toBeUndefined();
  });
});

// ============================================================
//  קבוצת בדיקות 4: sendTelegram (עם fetch מזויף!)
// ============================================================
describe("sendTelegram", () => {
  // לפני כל בדיקה: מחליפים את fetch הגלובלי בפונקציה מזויפת
  beforeEach(() => {
    global.fetch = vi.fn();
  });
  // אחרי כל בדיקה: מנקים את הזיוף כדי שלא ידלוף לבדיקה הבאה
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("שולח בקשה לכתובת הנכונה עם הנתונים הנכונים", async () => {
    // מגדירים שה-fetch המזויף יחזיר תשובת הצלחה
    (global.fetch as any).mockResolvedValue({ ok: true });

    await sendTelegram("FAKE_TOKEN", "12345", "שלום");

    // בודקים ש-fetch נקרא בדיוק פעם אחת
    expect(global.fetch).toHaveBeenCalledTimes(1);

    // בודקים שהכתובת מכילה את הטוקן
    const [calledUrl, options] = (global.fetch as any).mock.calls[0];
    expect(calledUrl).toContain("FAKE_TOKEN");
    expect(calledUrl).toContain("sendMessage");

    // בודקים שגוף הבקשה מכיל את ה-chat id ואת הטקסט
    const body = JSON.parse(options.body);
    expect(body.chat_id).toBe("12345");
    expect(body.text).toBe("שלום");
  });

  it("זורק שגיאה אם טלגרם מחזיר כישלון", async () => {
    // הפעם ה-fetch המזויף מחזיר תשובת שגיאה
    (global.fetch as any).mockResolvedValue({ ok: false, status: 401 });

    // מצפים שהפונקציה תזרוק שגיאה
    await expect(sendTelegram("BAD_TOKEN", "12345", "שלום")).rejects.toThrow(
      "Telegram failed: 401",
    );
  });
});
