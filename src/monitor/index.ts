// ============================================================
//  סוכן טיסות רב-יעדים  | שולח התראה בטלגרם על טיסה טובה
//  מקור נתונים: SerpApi (Google Flights) — נתונים אמיתיים כולל שעות
// ============================================================
// כל פעולה מוסברת בהערה כדי שתבין מה קורה בכל שלב.

import "dotenv/config"; // טוען את הקבצים מ-.env לתוך process.env
import type { FlightDeal } from "../core/types.js";
import { filterDeals } from "../core/filters.js";
import { buildMessage } from "../messages/flightMessage.js";
import { fetchIlsRate } from "../services/exchangeRate.js";
import {
  SearchSettings,
  searchFlights,
  fetchReturnInfo,
} from "../services/serpApi.js";
import { sendTelegram } from "../services/telegram.js";

// --- 1. קוראים את ההגדרות מתוך קובץ ה-.env ---
const {
  SERPAPI_KEY,
  TELEGRAM_BOT_TOKEN,
  TELEGRAM_CHAT_ID,
  ORIGIN = "TLV",
  DEPART_DATE = "2026-09-03",
  RETURN_DATE = "2026-09-06",
  DEPART_FROM_HOUR = "1",
  DEPART_TO_HOUR = "12",
  RETURN_FROM_HOUR = "13",
  RETURN_TO_HOUR = "22",
  MAX_PRICE_EUR = "1400",
  ADULTS = "1", // מספר נוסעים. נשלח ל-SerpApi כך שהמחיר חוזר לכל הקבוצה.
  NONSTOP_ONLY = "true", // "true" = רק טיסות ישירות. שים "false" כדי לאפשר קונקשן
} = process.env;

// MAX_STOPS: "0" = ישיר בלבד, "1" = עד עצירה אחת. כשמוגדר הוא גובר על NONSTOP_ONLY.
// MAX_DURATION_HOURS: תקרת משך ההלוך. זה מה שמוודא שה"עצירה האחת" היא קצרה.
const MAX_STOPS = process.env.MAX_STOPS;
const MAX_DURATION_HOURS = process.env.MAX_DURATION_HOURS;

// תמיכה בכמה יעדים בבת אחת. פורמט: DESTINATIONS="LCA,RHO,HER"
// תאימות לאחור: אם אין DESTINATIONS, נופלים ל-DESTINATION הישן (או KGS).
const DESTINATIONS = (
  process.env.DESTINATIONS ??
  process.env.DESTINATION ??
  "KGS"
)
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

// חדש: תמיכה בכמה נמענים. TELEGRAM_CHAT_ID יכול להיות "id1,id2,id3"
// (או chat_id בודד של קבוצה — אז כל הקבוצה מקבלת). תאימות לאחור לערך בודד.
const CHAT_IDS = (TELEGRAM_CHAT_ID ?? "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

// בדיקה קטנה שלא שכחנו למלא משהו
function requireEnv(name: string, value: string | undefined): string {
  if (!value || value.includes("הדבק")) {
    console.error(`❌ חסר ערך ב-.env: ${name}`);
    process.exit(1);
  }
  return value as string;
}
requireEnv("SERPAPI_KEY", SERPAPI_KEY);
requireEnv("TELEGRAM_BOT_TOKEN", TELEGRAM_BOT_TOKEN);
requireEnv("TELEGRAM_CHAT_ID", TELEGRAM_CHAT_ID);

// --- שולח הודעה אחת לכל הנמענים. כישלון אצל אחד לא מפיל את השאר. ---
// אם אף נמען לא קיבל, הריצה מסומנת ככישלון כדי שזה ייראה ב-GitHub Actions.
async function notify(text: string): Promise<boolean> {
  let sent = 0;
  for (const [i, id] of CHAT_IDS.entries()) {
    try {
      await sendTelegram(TELEGRAM_BOT_TOKEN!, id, text);
      sent++;
    } catch (err: any) {
      // הלוגים ב-GitHub ציבוריים, לכן מדפיסים מספר סידורי ולא את ה-chat ID
      console.error(`⚠️ שליחה לנמען ${i + 1} מתוך ${CHAT_IDS.length} נכשלה: ${err.message}`);
    }
  }
  if (sent === 0) process.exitCode = 1;
  return sent > 0;
}

// --- 2. מתרגם את משתני הסביבה להגדרות חיפוש ליעד אחד ---
function settingsFor(destination: string): SearchSettings {
  return {
    origin: ORIGIN,
    destination,
    departDate: DEPART_DATE,
    returnDate: RETURN_DATE,
    adults: parseInt(ADULTS),
    departFromHour: parseInt(DEPART_FROM_HOUR),
    departToHour: parseInt(DEPART_TO_HOUR),
    returnFromHour: parseInt(RETURN_FROM_HOUR),
    returnToHour: parseInt(RETURN_TO_HOUR),
    // MAX_STOPS גובר על NONSTOP_ONLY
    maxStops: MAX_STOPS
      ? parseInt(MAX_STOPS)
      : NONSTOP_ONLY !== "false"
        ? 0
        : undefined,
  };
}

// --- 3. הפונקציה הראשית שמחברת הכל ---
async function main() {
  const mode =
    MAX_STOPS !== undefined && MAX_STOPS !== ""
      ? `עד ${MAX_STOPS} עצירות` +
        (MAX_DURATION_HOURS ? `, עד ${MAX_DURATION_HOURS} שעות` : "")
      : NONSTOP_ONLY !== "false"
        ? "ישיר בלבד"
        : "כולל קונקשן";
  console.log(
    `🔍 מחפש טיסות (${mode}) ל-${DESTINATIONS.length} יעדים: ${DESTINATIONS.join(", ")}`,
  );

  // אוספים דילים מכל היעדים לרשימה אחת. יעד שנופל לא מפיל את השאר.
  const allDeals: FlightDeal[] = [];
  const failed = new Set<string>(); // יעדים שהחיפוש בהם נכשל, להבדיל מ"אין טיסות"
  for (const dest of DESTINATIONS) {
    try {
      const { deals } = await searchFlights(SERPAPI_KEY!, settingsFor(dest));
      console.log(`  ${ORIGIN}→${dest}: נמצאו ${deals.length} טיסות.`);
      allDeals.push(...deals);
    } catch (err: any) {
      console.error(`  ⚠️ שגיאה ביעד ${dest}: ${err.message}`);
      failed.add(dest);
    }
  }

  // חיפוש שנכשל הוא תקלה, לא "אין טיסות" — מדווחים עליו בנפרד.
  if (failed.size > 0) {
    await notify(
      `⏳ הפעם לא הצלחנו לבדוק מחירים ל-${[...failed].join("/")} ` +
        `(${DEPART_DATE} → ${RETURN_DATE}).\nננסה שוב בבדיקה הבאה.`,
    );
    if (failed.size === DESTINATIONS.length) return;
  }

  // אם אף יעד לא החזיר שום דבר מ-SerpApi — הודעת "פעימת לב" אחת (הבוט חי, פשוט אין נתונים).
  if (allDeals.length === 0) {
    const heartbeat =
      `🔎 עדיין לא פורסמו טיסות מ-${ORIGIN} ל-${DESTINATIONS.join("/")} ` +
      `(${DEPART_DATE} → ${RETURN_DATE}).\nנמשיך לבדוק ונעדכן בבדיקה הבאה.`;
    await notify(heartbeat);
    return;
  }

  // ציד מחיר: המחיר כבר לא שער שחוסם דיווח, אלא יעד שההודעה מסמנת מולו.
  // בלי זה ריצה שכולה מעל היעד מחזירה "❌" ואנחנו לא לומדים מה הרצפה בפועל.
  const target = parseFloat(MAX_PRICE_EUR);
  const criteria = {
    fromHour: parseInt(DEPART_FROM_HOUR),
    toHour: parseInt(DEPART_TO_HOUR),
    maxPrice: Infinity,
    maxStops: MAX_STOPS ? parseInt(MAX_STOPS) : undefined,
    maxDurationMin: MAX_DURATION_HOURS
      ? parseInt(MAX_DURATION_HOURS) * 60
      : undefined,
  };

  // שער אחד לכל הריצה. אם השירות לא זמין ממשיכים ביורו בלבד.
  const ilsRate = await fetchIlsRate();
  if (!ilsRate) console.error("⚠️ אין שער שקל — ההודעות יישלחו ביורו בלבד.");

  // חדש: דיווח נפרד לכל יעד, תמיד — גם אם לא נמצאה בו טיסה מתאימה.
  // קריאת חזור אחת לכל היותר ליעד (כלומר עד DESTINATIONS.length קריאות
  // חזור בסך הכול לריצה, לא יותר), כדי לא לפוצץ את מכסת SerpApi.
  for (const dest of DESTINATIONS) {
    if (failed.has(dest)) continue; // כבר דווח למעלה
    const destDeals = allDeals.filter((d) => d.destination === dest);
    const inWindow = filterDeals(destDeals, criteria);

    if (inWindow.length === 0) {
      const note =
        `🔎 ${dest}: עוד לא מצאנו טיסה שמתאימה בדיוק למה שחיפשת ` +
        `(${DEPART_DATE} → ${RETURN_DATE}, ${ADULTS} נוסעים).\n` +
        `נמשיך לחפש ונעדכן בבדיקה הבאה.`;
      await notify(note);
      console.log(`ℹ️ אין טיסה שעומדת בתנאים ל-${dest}.`);
      continue;
    }

    inWindow.sort((a, b) => a.price - b.price);
    const cheapest = inWindow[0];

    // קריאה שנייה: מביאים את שעת + חברת החזור של הזולה ביותר ליעד הזה
    if (cheapest.departureToken && cheapest.destination) {
      const ret = await fetchReturnInfo(
        SERPAPI_KEY!,
        settingsFor(cheapest.destination),
        cheapest.departureToken,
      );
      if (ret) {
        cheapest.returnTime = ret.time;
        cheapest.returnAirline = ret.airline;
        cheapest.returnLayovers = ret.layovers;
      }
    }

    // מעבירים את מספר הנוסעים כדי שההודעה תציג מחיר לקבוצה + בערך לאדם
    const avg =
      inWindow.reduce((sum, d) => sum + d.price, 0) / inWindow.length;
    const msg = buildMessage(
      cheapest,
      ORIGIN,
      dest,
      parseInt(ADULTS),
      target,
      avg,
      ilsRate,
    );
    const delivered = await notify(msg);
    console.log(`${delivered ? "📲 נשלחה התראה" : "❌ ההתראה לא נשלחה"} (${dest}) — ${cheapest.price}€, יעד ${target}€`);
  }
}

main().catch(async (err) => {
  console.error("שגיאה:", err.message);
  // אם הקוד נפל — מנסים להודיע בטלגרם כדי שתדע מיד שיש תקלה.
  try {
    if (
      TELEGRAM_BOT_TOKEN &&
      CHAT_IDS.length > 0 &&
      !TELEGRAM_BOT_TOKEN.includes("הדבק")
    ) {
      await notify(`⚠️ תקלה בבוט הטיסות:\n${err.message}`);
    }
  } catch {
    console.error("גם שליחת הודעת השגיאה לטלגרם נכשלה.");
  }
  process.exit(1);
});
