// ============================================================
//  flightLogic.ts — הלוגיקה ה"טהורה" של הסוכן, מופרדת כדי שאפשר לבדוק אותה
// ============================================================
// הפרדנו את החלקים האלה מ-index.ts כדי שבדיקות היחידה יוכלו לייבא
// ולבדוק אותם בבידוד, בלי להריץ את כל התוכנית.

// טיפוס שמתאר טיסה אחת אחרי שעיבדנו אותה
export interface FlightDeal {
  price: number;
  departTime: string; // פורמט "2026-09-03 13:40"
  airline: string; // החברה של ההלוךs
  departureToken?: string; // אסימון שמשמש להבאת פרטי החזור (קריאה שנייה)
  returnTime?: string; // שעת יציאה בחזור — מתמלא אחרי הקריאה השנייה
  returnAirline?: string; // החברה של החזור — מתמלא אחרי הקריאה השנייה
  destination?: string; // חדש: קוד היעד של הדיל (LCA/RHO/HER) — לתמיכה בכמה יעדים
  stops?: number; // חדש: מספר עצירות בהלוך (0 = ישיר)
  durationMin?: number; // חדש: משך ההלוך בדקות — בלי זה "הזול ביותר" יכול להיות מלכודת של 35 שעות
}

// הקריטריונים לסינון — מועברים כפרמטר במקום לקרוא מ-env,
// כך שבבדיקה אפשר לתת ערכים קבועים וצפויים.
export interface FilterCriteria {
  fromHour: number;
  toHour: number;
  maxPrice: number;
  maxStops?: number; // חדש: עד כמה עצירות. לא מוגדר = בלי הגבלה.
  maxDurationMin?: number; // חדש: תקרת משך ההלוך. זה מה שחוסם "עצירה אחת" של 14 שעות.
}

// שער יורו-שקל יומי, עם התאריך שלו (בסופי שבוע זה השער האחרון שפורסם)
export interface IlsRate {
  rate: number; // כמה שקלים שווה יורו אחד
  date: string; // "2026-12-29"
}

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

// --- בניית טקסט ההודעה לטלגרם ---
// גם זו פונקציה טהורה — מקבלת טיסה ומחזירה מחרוזת. קלה לבדיקה.
export function buildMessage(
  d: FlightDeal,
  origin: string,
  destination: string,
  adults: number = 1, // חדש: מספר נוסעים. ברירת מחדל 1 (שומר על תאימות לטסטים).
  targetPrice?: number, // חדש: מחיר היעד. בלעדיו ההודעה תמיד "נמצאה טיסה טובה".
  avgPrice?: number, // חדש: ממוצע כל התוצאות בריצה — נותן הקשר לזולה ביותר.
  ilsRate?: IlsRate, // חדש: שער יומי. בלעדיו ההודעה ביורו בלבד.
): string {
  // " (₪3,893)" ליד כל מחיר ביורו, או כלום כשאין שער
  const ils = (eur: number): string =>
    ilsRate
      ? ` (₪${Math.round(eur * ilsRate.rate).toLocaleString("en-US")})`
      : "";

  // במצב ציד מחיר אנחנו מדווחים על הזולה ביותר תמיד, גם מעל היעד —
  // אז הכותרת היא שמבדילה בין דיל אמיתי לבין "זה הרצפה כרגע".
  const hitTarget = targetPrice === undefined || d.price <= targetPrice;
  const header = hitTarget
    ? `✈️ <b>נמצאה טיסה טובה!</b>`
    : `📊 <b>הזולה ביותר כרגע</b> — מעל היעד: ${targetPrice} EUR${ils(targetPrice)}`;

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
  const outboundLine = `🛫 הלוך: ${d.airline} — ${d.departTime}${stopsText}${durationText}`;

  // שורת החזור — רק אם הבאנו את פרטי החזור. מציגה את החברה של החזור
  // (ולא של ההלוך!), כי בטיסה הלוך-חזור הן יכולות להיות שונות.
  const returnLine = d.returnTime
    ? `\n🛬 חזור: ${d.returnAirline ? d.returnAirline + " — " : ""}${d.returnTime}`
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
  const rateLine = ilsRate
    ? `\n💱 שער יומי: 1 EUR = ${ilsRate.rate.toFixed(2)} ₪ (${ilsRate.date})`
    : "";
  const priceLines =
    `\n\n💰 מחיר הלוך-חזור ל-${adults} נוסעים: ${d.price} EUR${ils(d.price)}` +
    `\n👤 בערך לכל אחד: ~${perPerson} EUR${ils(d.price / adults)}` +
    avgLine +
    rateLine;

  return (
    `${header}\n\n` +
    `מסלול: ${origin} ⇄ ${destination}\n\n` +
    outboundLine +
    returnLine +
    priceLines
  );
}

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

// --- שליחת הודעה לטלגרם ---
// מקבלת את הטוקן וה-chat id כפרמטרים (לא קוראת מ-env), כדי שבבדיקה
// נוכל לזייף את fetch ולוודא שהבקשה נבנית נכון — בלי לשלוח באמת.
export async function sendTelegram(
  botToken: string,
  chatId: string,
  text: string,
): Promise<void> {
  const url = `https://api.telegram.org/bot${botToken}/sendMessage`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text, parse_mode: "HTML" }),
  });
  if (!res.ok) {
    throw new Error(`Telegram failed: ${res.status}`);
  }
}
