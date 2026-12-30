// ============================================================
//  flightMessage.ts — טקסט ההודעה על טיסה
// ============================================================

import type { FlightDeal, IlsRate } from "../core/types.js";

// טקסט שמגיע מבחוץ, כמו שם חברת תעופה, לא יכול להפוך לעיצוב או לקישור בהודעה
const escapeHtml = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// --- בניית טקסט ההודעה לטלגרם ---
// גם זו פונקציה טהורה — מקבלת טיסה ומחזירה מחרוזת. קלה לבדיקה.
export function buildMessage(
  d: FlightDeal,
  origin: string,
  destination: string,
  adults: number = 1, // חדש: מספר נוסעים. ברירת מחדל 1 (שומר על תאימות לטסטים).
  targetPrice?: number, // חדש: מחיר היעד. בלעדיו הכותרת היא "הזולה ביותר כרגע".
  avgPrice?: number, // חדש: ממוצע כל התוצאות בריצה — נותן הקשר לזולה ביותר.
  ilsRate?: IlsRate, // חדש: שער יומי. בלעדיו ההודעה ביורו בלבד.
  typicalRange?: [number, number], // טווח המחירים הרגיל, לכל הקבוצה
): string {
  // " (₪3,893)" ליד כל מחיר ביורו, או כלום כשאין שער
  const ils = (eur: number): string =>
    ilsRate
      ? ` (₪${Math.round(eur * ilsRate.rate).toLocaleString("en-US")})`
      : "";

  // במצב ציד מחיר אנחנו מדווחים על הזולה ביותר תמיד, גם מעל היעד —
  // אז הכותרת היא שמבדילה בין דיל אמיתי לבין "זה הרצפה כרגע".
  const hitTarget = targetPrice !== undefined && d.price <= targetPrice;
  const header = hitTarget
    ? `✈️ <b>נמצאה טיסה טובה!</b>`
    : `📊 <b>הזולה ביותר כרגע</b>` +
      (targetPrice === undefined
        ? ""
        : ` — מעל היעד: ${targetPrice} EUR${ils(targetPrice)}`);

  // שורת ההלוך — תמיד מופיעה, עם החברה של ההלוך
  const stopsText =
    d.stops === undefined
      ? ""
      : d.stops === 0
        ? " · ישיר"
        : d.stops === 1
          ? " · עצירה אחת"
          : ` · ${d.stops} עצירות`;
  const durationText =
    d.durationMin === undefined
      ? ""
      : ` · ${Math.floor(d.durationMin / 60)}ש ${d.durationMin % 60}ד`;
  const outboundLine = `🛫 הלוך: ${escapeHtml(d.airline)} — ${d.departTime}${stopsText}${durationText}`;

  // שורת החזור — רק אם הבאנו את פרטי החזור. מציגה את החברה של החזור
  // (ולא של ההלוך!), כי בטיסה הלוך-חזור הן יכולות להיות שונות.
  const returnLine = d.returnTime
    ? `\n🛬 חזור: ${d.returnAirline ? escapeHtml(d.returnAirline) + " — " : ""}${d.returnTime}`
    : "";

  // מחיר: הסכום מ-SerpApi הוא כבר לכל הנוסעים (כי שולחים adults).
  // מחשבים גם בערך-לאדם, מעוגל למספר שלם.
  const perPerson = Math.round(d.price / adults);
  // הממוצע הוא מד הזדמנות: זולה ביותר הרבה מתחתיו = דיל אמיתי ולא סתם מסלול זול.
  const avgLine =
    avgPrice === undefined
      ? ""
      : `\n📉 ממוצע התוצאות בריצה: ${Math.round(avgPrice)} EUR${ils(avgPrice)}` +
        ` — ${Math.round(((avgPrice - d.price) / avgPrice) * 100)}% מתחת לממוצע`;
  const rangeLine = typicalRange
    ? `\n📈 הטווח הרגיל: ${typicalRange[0]}–${typicalRange[1]} EUR`
    : "";
  const rateLine = ilsRate
    ? `\n💱 שער יומי: 1 EUR = ${ilsRate.rate.toFixed(2)} ₪ (${ilsRate.date})`
    : "";
  const priceLines =
    `\n\n💰 מחיר הלוך-חזור ל-${adults} נוסעים: ${d.price} EUR${ils(d.price)}` +
    `\n👤 בערך לכל אחד: ~${perPerson} EUR${ils(d.price / adults)}` +
    avgLine +
    rangeLine +
    rateLine;

  return (
    `${header}\n\n` +
    `מסלול: ${origin} ⇄ ${destination}\n\n` +
    outboundLine +
    returnLine +
    priceLines
  );
}
