// ============================================================
//  exchangeRate.ts — שער יורו-שקל
// ============================================================

import type { IlsRate } from "../core/types.js";

// --- שער יורו-שקל יומי (Frankfurter, חינמי ובלי מפתח) ---
// השקלים הם תוספת נוחות: כל כישלון מחזיר undefined וההודעה יוצאת ביורו בלבד.
export async function fetchIlsRate(): Promise<IlsRate | undefined> {
  try {
    const res = await fetch(
      "https://api.frankfurter.dev/v1/latest?base=EUR&symbols=ILS",
      { signal: AbortSignal.timeout(10_000) }, // שירות תקוע לא יעכב את ההתראה
    );
    if (!res.ok) return undefined;
    const data = (await res.json()) as any;
    const rate = data?.rates?.ILS;
    if (typeof rate !== "number" || rate <= 0) return undefined;
    return { rate, date: data.date };
  } catch {
    return undefined;
  }
}
