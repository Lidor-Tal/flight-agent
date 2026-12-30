// ============================================================
//  commands.ts — קריאת פקודות מטלגרם ובדיקת הערכים שלהן
// ============================================================
// פונקציה טהורה: לא שולחת, לא שומרת ולא מחפשת. היא מחזירה מה צריך לקרות,
// והבוט מבצע. הודעות השגיאה לא מצטטות את מה שהאדם כתב, ולכן אין מה לסנן בהן.

// הגדרות החיפוש של אדם אחד
export interface WatchSettings {
  origin: string;
  destination?: string;
  departDate?: string; // "2027-09-23"
  returnDate?: string;
  adults: number;
  targetPrice?: number; // ביורו, לכל הקבוצה
  maxStops: number;
  maxDurationHours?: number;
}

export const DEFAULT_SETTINGS: WatchSettings = {
  origin: "TLV",
  adults: 1,
  maxStops: 0,
};

export type CommandResult =
  | { type: "join"; code?: string }
  | { type: "update"; settings: WatchSettings; reply: string }
  | { type: "search" }
  | { type: "status" }
  | { type: "stop" } // רק אחרי אישור עם /stop yes
  | { type: "reply"; reply: string }; // תשובה בלבד, שום דבר לא משתנה

const MAX_DAYS_AHEAD = 330; // חברות התעופה לא מפרסמות טיסות רחוק יותר

export const HELP = `הפקודות שלי:

/to BKK — לאן טסים
/dates 2027-09-23 2027-10-15 — תאריכי הלוך וחזור
/from TLV — מאיפה טסים
/people 2 — מספר נוסעים
/price 1700 — מחיר יעד ביורו, לכל הקבוצה
/stops 1 — עצירות לכל היותר (0 עד 2)
/duration 18 — שעות טיסה לכל היותר בהלוך, או off לביטול
/search — חיפוש עכשיו, פעם ביום
/status — ההגדרות והחיפוש הבא
/stop — עזיבה ומחיקת הנתונים`;

export function canSearch(s: WatchSettings): boolean {
  return Boolean(s.destination && s.departDate && s.returnDate);
}

// סיכום ההגדרות, ומה עוד חסר כדי להתחיל לחפש
export function describeSettings(s: WatchSettings): string {
  const stops =
    s.maxStops === 0
      ? "ישיר בלבד"
      : s.maxStops === 1
        ? "עד עצירה אחת"
        : `עד ${s.maxStops} עצירות`;
  const lines = [
    `מסלול: ${s.origin} ⇄ ${s.destination ?? "עוד לא נבחר"}`,
    `תאריכים: ${s.departDate ? `${s.departDate} → ${s.returnDate}` : "עוד לא נבחרו"}`,
    `נוסעים: ${s.adults}`,
    `מחיר יעד: ${s.targetPrice ? `${s.targetPrice} EUR` : "לא הוגדר"}`,
    `עצירות: ${stops}`,
    `משך הלוך: ${s.maxDurationHours ? `עד ${s.maxDurationHours} שעות` : "בלי הגבלה"}`,
  ];
  const missing = [
    ...(s.destination ? [] : ["/to BKK"]),
    ...(s.departDate ? [] : ["/dates 2027-09-23 2027-10-15"]),
  ];
  if (missing.length > 0)
    lines.push("", `כדי להתחיל לחפש חסר עוד: ${missing.join(" וגם ")}`);
  return lines.join("\n");
}

// מספר שלם בטווח, או undefined
function wholeNumber(
  value: string | undefined,
  min: number,
  max: number,
): number | undefined {
  if (!value || !/^\d{1,6}$/.test(value)) return undefined;
  const n = Number(value);
  return n >= min && n <= max ? n : undefined;
}

function airportCode(value: string | undefined): string | undefined {
  return value && /^[a-z]{3}$/i.test(value) ? value.toUpperCase() : undefined;
}

// מספר הימים מאז 1970, או undefined כשהתאריך לא קיים (למשל 30 בפברואר)
function dayNumber(date: string): number | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return undefined;
  const parsed = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return undefined;
  if (parsed.toISOString().slice(0, 10) !== date) return undefined;
  return parsed.getTime() / 86_400_000;
}

// today: התאריך של היום בישראל, "2026-12-30"
export function handleCommand(
  text: string,
  settings: WatchSettings,
  today: string,
): CommandResult {
  const [first, ...args] = text.trim().split(/\s+/);
  const command = first.split("@")[0].toLowerCase(); // בקבוצה מגיע "/to@BotName"
  const reply = (r: string): CommandResult => ({ type: "reply", reply: r });
  const update = (change: Partial<WatchSettings>): CommandResult => {
    const next = { ...settings, ...change };
    return {
      type: "update",
      settings: next,
      reply: `✅ עודכן\n\n${describeSettings(next)}`,
    };
  };

  switch (command) {
    case "/start":
      return { type: "join", code: args[0] };

    case "/from": {
      const origin = airportCode(args[0]);
      if (!origin || args.length !== 1)
        return reply("צריך קוד שדה תעופה של 3 אותיות. למשל: /from TLV");
      if (origin === settings.destination)
        return reply("המוצא והיעד זהים. צריך לבחור שני שדות תעופה שונים.");
      return update({ origin });
    }

    case "/to": {
      const destination = airportCode(args[0]);
      if (!destination || args.length !== 1)
        return reply("צריך קוד שדה תעופה של 3 אותיות. למשל: /to BKK");
      if (destination === settings.origin)
        return reply("המוצא והיעד זהים. צריך לבחור שני שדות תעופה שונים.");
      return update({ destination });
    }

    case "/dates": {
      const [departDate, returnDate] = args;
      const depart = dayNumber(departDate ?? "");
      const ret = dayNumber(returnDate ?? "");
      const now = dayNumber(today)!;
      if (depart === undefined || ret === undefined || args.length !== 2)
        return reply(
          "צריך שני תאריכים קיימים, הלוך ואז חזור. למשל: /dates 2027-09-23 2027-10-15",
        );
      if (depart <= now) return reply("תאריך ההלוך צריך להיות ממחר והלאה.");
      if (ret <= depart) return reply("תאריך החזור צריך להיות אחרי ההלוך.");
      if (ret > now + MAX_DAYS_AHEAD)
        return reply(
          `אפשר לחפש עד ${MAX_DAYS_AHEAD} ימים קדימה, כי טיסות רחוקות יותר עוד לא פורסמו.`,
        );
      return update({ departDate, returnDate });
    }

    case "/people": {
      const adults = wholeNumber(args[0], 1, 9);
      if (adults === undefined || args.length !== 1)
        return reply("צריך מספר נוסעים בין 1 ל-9. למשל: /people 2");
      return update({ adults });
    }

    case "/price": {
      const targetPrice = wholeNumber(args[0], 1, 999_999);
      if (targetPrice === undefined || args.length !== 1)
        return reply(
          "צריך מחיר ביורו לכל הקבוצה, במספר שלם. למשל: /price 1700",
        );
      return update({ targetPrice });
    }

    case "/stops": {
      const maxStops = wholeNumber(args[0], 0, 2);
      if (maxStops === undefined || args.length !== 1)
        return reply("אפשר לבחור 0, 1 או 2 עצירות. למשל: /stops 1");
      return update({ maxStops });
    }

    case "/duration": {
      if (args.length === 1 && args[0].toLowerCase() === "off")
        return update({ maxDurationHours: undefined });
      const maxDurationHours = wholeNumber(args[0], 1, 60);
      if (maxDurationHours === undefined || args.length !== 1)
        return reply(
          "צריך מספר שעות בין 1 ל-60, או off לביטול. למשל: /duration 18",
        );
      return update({ maxDurationHours });
    }

    case "/search":
      return canSearch(settings)
        ? { type: "search" }
        : reply(`עוד אי אפשר לחפש.\n\n${describeSettings(settings)}`);

    case "/status":
      return { type: "status" };

    case "/stop":
      return args.length === 1 && args[0].toLowerCase() === "yes"
        ? { type: "stop" }
        : reply(
            "לעזוב ולמחוק את כל הנתונים שלך? אי אפשר לשחזר אותם.\nלאישור: /stop yes",
          );

    case "/help":
      return reply(HELP);

    default:
      return reply(`לא הכרתי את הפקודה הזאת.\n\n${HELP}`);
  }
}
