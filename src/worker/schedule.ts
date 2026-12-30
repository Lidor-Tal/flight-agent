// ============================================================
//  schedule.ts — מתי מחפשים
// ============================================================

const DAY_MS = 86_400_000;
const SEARCH_DAYS = [0, 3]; // ראשון ורביעי
const SEARCH_HOUR_UTC = 7;

// החיפוש האוטומטי הבא, תמיד אחרי now
export function nextScheduled(now: number): number {
  const d = new Date(now);
  let at = Date.UTC(
    d.getUTCFullYear(),
    d.getUTCMonth(),
    d.getUTCDate(),
    SEARCH_HOUR_UTC,
  );
  while (at <= now || !SEARCH_DAYS.includes(new Date(at).getUTCDay()))
    at += DAY_MS;
  return at;
}

// התאריך בישראל, "2026-12-30"
export function israelDate(now: number): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jerusalem",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}
