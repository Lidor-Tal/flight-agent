// ============================================================
//  filters.ts — סינון ובחירת טיסות, בלי רשת ובלי משתני סביבה
// ============================================================

import type { FlightDeal, FilterCriteria } from "./types.js";

// --- סינון טיסות לפי חלון שעות + מחיר ---
// פונקציה "טהורה": אותו קלט -> תמיד אותו פלט, בלי תופעות לוואי.
// זה מה שהופך אותה לקלה ובטוחה לבדיקה.
export function filterDeals(
  deals: FlightDeal[],
  criteria: FilterCriteria,
): FlightDeal[] {
  return deals.filter((d) => {
    // "2026-09-03 13:40" -> אחרי הרווח "13:40" -> לפני הנקודתיים -> 13
    const hour = parseInt(d.departTime.split(" ")[1].split(":")[0]);
    const inTimeWindow = hour >= criteria.fromHour && hour <= criteria.toHour;
    const inBudget = d.price <= criteria.maxPrice;
    // שני הבאים נאכפים רק כשהוגדרו, כדי לא לשנות התנהגות למוניטורים הקיימים.
    // טיסה בלי הנתון עוברת — עדיף לדווח עליה מאשר להעלים אותה בשקט.
    const okStops =
      criteria.maxStops === undefined ||
      d.stops === undefined ||
      d.stops <= criteria.maxStops;
    const okDuration =
      criteria.maxDurationMin === undefined ||
      d.durationMin === undefined ||
      d.durationMin <= criteria.maxDurationMin;
    return inTimeWindow && inBudget && okStops && okDuration;
  });
}

// --- בחירת ההצעה הזולה מתוך תשובה גולמית של SerpApi ---
// SerpApi מחזיר לפי "הכי טובות" ולא לפי מחיר. הצעה בלי מחיר נבחרת רק כשאין אחרת.
export function pickCheapestOffer<T extends { price?: number }>(
  offers: T[],
): T | undefined {
  return [...offers].sort(
    (a, b) => (a.price ?? Number.MAX_VALUE) - (b.price ?? Number.MAX_VALUE),
  )[0];
}
