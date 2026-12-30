import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { sendTelegram } from "./telegram.js";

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
