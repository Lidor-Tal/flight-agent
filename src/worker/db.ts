// ============================================================
//  db.ts — כל הגישה למסד הנתונים
// ============================================================
// ערכים תמיד עוברים דרך bind ולא נכנסים לטקסט השאילתה.
// פעולות של אדם מוגבלות ל-chat ID שלו, ופעולות של חיפוש למספר הפנימי.

import type { D1Database } from "@cloudflare/workers-types";
import type { FlightDeal, Layover } from "../core/types.js";
import { DEFAULT_SETTINGS, type WatchSettings } from "../bot/commands.js";

export const MAX_PEOPLE = 8;
const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const MAX_WRONG_CODES = 5;

export interface Watch {
  id: number;
  chatId: string;
  paused: boolean;
  settings: WatchSettings;
  nextSearchAt?: number;
  waitingSince?: number;
  budgetNotified: boolean;
  failures: number;
}

export type Outcome = "found" | "no_match" | "not_on_sale" | "failed";

function toWatch(row: any): Watch {
  const optional = <T>(v: T | null): T | undefined => v ?? undefined;
  return {
    id: row.id,
    chatId: row.chat_id,
    paused: row.paused === 1,
    settings: {
      origin: row.origin,
      destination: optional(row.destination),
      departDate: optional(row.depart_date),
      returnDate: optional(row.return_date),
      adults: row.adults,
      targetPrice: optional(row.target_price),
      maxStops: row.max_stops,
      maxDurationHours: optional(row.max_duration_hours),
    },
    nextSearchAt: optional(row.next_search_at),
    waitingSince: optional(row.waiting_since),
    budgetNotified: row.budget_notified === 1,
    failures: row.failures,
  };
}

// --- הודעות נכנסות ---

// true רק בפעם הראשונה שההודעה הזאת מגיעה
export async function claimUpdate(
  db: D1Database,
  updateId: number,
  now: number,
): Promise<boolean> {
  const { meta } = await db
    .prepare("INSERT OR IGNORE INTO updates (id, received_at) VALUES (?, ?)")
    .bind(updateId, now)
    .run();
  return meta.changes === 1;
}

export interface Sender {
  messages: number; // כמה הודעות בדקה הנוכחית, כולל זו
  blockedUntil: number;
}

export async function countMessage(
  db: D1Database,
  chatId: string,
  now: number,
): Promise<Sender> {
  const row = await db
    .prepare(
      `INSERT INTO senders (chat_id, minute, messages) VALUES (?1, ?2, 1)
       ON CONFLICT (chat_id) DO UPDATE SET
         messages = CASE WHEN minute = ?2 THEN messages + 1 ELSE 1 END,
         minute = ?2
       RETURNING messages, blocked_until`,
    )
    .bind(chatId, Math.floor(now / MINUTE_MS))
    .first<any>();
  return { messages: row.messages, blockedUntil: row.blocked_until };
}

// מחזיר true אם הקוד השגוי הזה הוביל לחסימה של שעה
export async function recordWrongCode(
  db: D1Database,
  chatId: string,
  now: number,
): Promise<boolean> {
  const row = await db
    .prepare(
      `UPDATE senders SET
         blocked_until = CASE WHEN wrong_codes + 1 >= ?2 THEN ?3 ELSE blocked_until END,
         wrong_codes = CASE WHEN wrong_codes + 1 >= ?2 THEN 0 ELSE wrong_codes + 1 END
       WHERE chat_id = ?1 RETURNING blocked_until`,
    )
    .bind(chatId, MAX_WRONG_CODES, now + HOUR_MS)
    .first<any>();
  return (row?.blocked_until ?? 0) > now;
}

// true רק בפעם הראשונה, כדי שזר יקבל תשובה אחת בלבד
export async function claimInviteNotice(
  db: D1Database,
  chatId: string,
): Promise<boolean> {
  const { meta } = await db
    .prepare("UPDATE senders SET notified = 1 WHERE chat_id = ? AND notified = 0")
    .bind(chatId)
    .run();
  return meta.changes === 1;
}

// --- אנשים ---

export async function getWatch(
  db: D1Database,
  chatId: string,
): Promise<Watch | undefined> {
  const row = await db
    .prepare("SELECT * FROM watches WHERE chat_id = ?")
    .bind(chatId)
    .first();
  return row ? toWatch(row) : undefined;
}

// false כשכל המקומות תפוסים. הספירה וההוספה באותה שאילתה, אז שניים לא יתפסו מקום אחד
export async function addWatch(
  db: D1Database,
  chatId: string,
): Promise<boolean> {
  const { meta } = await db
    .prepare(
      `INSERT INTO watches (chat_id, origin, adults, max_stops)
       SELECT ?1, ?2, ?3, ?4 WHERE (SELECT COUNT(*) FROM watches) < ?5`,
    )
    .bind(
      chatId,
      DEFAULT_SETTINGS.origin,
      DEFAULT_SETTINGS.adults,
      DEFAULT_SETTINGS.maxStops,
      MAX_PEOPLE,
    )
    .run();
  return meta.changes > 0;
}

// מוחק גם את החיפושים והטיסות, דרך ON DELETE CASCADE
export async function deleteWatch(
  db: D1Database,
  chatId: string,
): Promise<void> {
  await db.batch([
    db.prepare("DELETE FROM watches WHERE chat_id = ?").bind(chatId),
    db.prepare("DELETE FROM senders WHERE chat_id = ?").bind(chatId),
  ]);
}

const COLUMNS: Record<keyof WatchSettings, string> = {
  origin: "origin",
  destination: "destination",
  departDate: "depart_date",
  returnDate: "return_date",
  adults: "adults",
  targetPrice: "target_price",
  maxStops: "max_stops",
  maxDurationHours: "max_duration_hours",
};

// שומר רק את מה שהשתנה, כדי ששתי פקודות שמגיעות יחד לא ידרסו זו את זו.
// nextSearchAt נקבע רק אם עוד אין חיפוש מתוכנן והיעד והתאריכים מלאים.
export async function saveSettings(
  db: D1Database,
  chatId: string,
  before: WatchSettings,
  after: WatchSettings,
  nextSearchAt: number,
): Promise<void> {
  const keys = (Object.keys(COLUMNS) as (keyof WatchSettings)[]).filter(
    (k) => before[k] !== after[k],
  );
  await db.batch([
    ...keys.map((k) =>
      db
        .prepare(`UPDATE watches SET ${COLUMNS[k]} = ? WHERE chat_id = ?`)
        .bind(after[k] ?? null, chatId),
    ),
    db
      .prepare(
        `UPDATE watches SET next_search_at = ?
         WHERE chat_id = ? AND next_search_at IS NULL
           AND destination IS NOT NULL AND depart_date IS NOT NULL`,
      )
      .bind(nextSearchAt, chatId),
  ]);
}

// false כשכבר היה /search היום
export async function requestSearch(
  db: D1Database,
  chatId: string,
  today: string,
  now: number,
): Promise<boolean> {
  const { meta } = await db
    .prepare(
      `UPDATE watches SET next_search_at = ?1, waiting_since = ?1,
         late_notified = 0, last_manual_on = ?2
       WHERE chat_id = ?3 AND last_manual_on IS NOT ?2`,
    )
    .bind(now, today, chatId)
    .run();
  return meta.changes === 1;
}

export async function setPaused(
  db: D1Database,
  chatId: string,
  paused: boolean,
): Promise<void> {
  await db
    .prepare("UPDATE watches SET paused = ? WHERE chat_id = ?")
    .bind(paused ? 1 : 0, chatId)
    .run();
}

// --- חיפושים ---

// לוקח אדם אחד שהגיע זמנו. מועד החיפוש הבא נשמר לפני החיפוש,
// כך שקריסה באמצע לא תגרום לחיפושים חוזרים שיבזבזו את המכסה.
export async function claimDueWatch(
  db: D1Database,
  now: number,
  nextSearchAt: number,
): Promise<Watch | undefined> {
  const row = await db
    .prepare(
      `UPDATE watches SET next_search_at = ?2
       WHERE id = (
         SELECT id FROM watches WHERE paused = 0 AND next_search_at <= ?1
         ORDER BY next_search_at, id LIMIT 1
       ) AND next_search_at <= ?1
       RETURNING *`,
    )
    .bind(now, nextSearchAt)
    .first();
  return row ? toWatch(row) : undefined;
}

// מי שמחכה ל-/search יותר מ-5 דקות. אם החיפוש שלו אבד בקריסה, הוא חוזר לתור פעם אחת.
export async function claimLateWatches(
  db: D1Database,
  now: number,
): Promise<string[]> {
  const { results } = await db
    .prepare(
      `UPDATE watches SET late_notified = 1, next_search_at = MIN(next_search_at, ?1)
       WHERE waiting_since <= ?2 AND late_notified = 0 AND paused = 0
       RETURNING chat_id`,
    )
    .bind(now, now - 5 * MINUTE_MS)
    .all<any>();
  return results.map((r) => r.chat_id);
}

export interface SearchRecord {
  outcome: Outcome;
  typicalRange?: [number, number];
  ilsRate?: number;
  googleUrl?: string;
  deals: FlightDeal[];
}

// "VIE 130, DXB 90", או null בטיסה ישירה
const layoverText = (layovers: Layover[] = []): string | null =>
  layovers.map((l) => `${l.airport} ${l.minutes}`).join(", ") || null;

function insertSearch(
  db: D1Database,
  id: string,
  watch: Watch,
  now: number,
  record: SearchRecord,
) {
  const s = watch.settings;
  return db
    .prepare(
      `INSERT INTO searches (id, watch_id, searched_at, origin, destination,
         depart_date, return_date, adults, source, outcome,
         typical_low, typical_high, ils_rate, google_url)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'serpapi', ?, ?, ?, ?, ?)`,
    )
    .bind(
      id,
      watch.id,
      now,
      s.origin,
      s.destination,
      s.departDate,
      s.returnDate,
      s.adults,
      record.outcome,
      record.typicalRange?.[0] ?? null,
      record.typicalRange?.[1] ?? null,
      record.ilsRate ?? null,
      record.googleUrl ?? null,
    );
}

// שומר תוצאה ומאפס את מוני הכישלון. הכול או כלום.
// אם האדם עזב באמצע החיפוש, השמירה נכשלת ושום דבר לא נשאר.
export async function saveResult(
  db: D1Database,
  watch: Watch,
  now: number,
  record: SearchRecord,
): Promise<void> {
  const id = crypto.randomUUID();
  await db.batch([
    insertSearch(db, id, watch, now, record),
    ...record.deals.map((d) =>
      db
        .prepare(
          `INSERT INTO offers (search_id, price, airline, flight_numbers,
             depart_time, arrive_time, duration_min, stops, return_time, return_airline,
             layovers, return_layovers)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          id,
          d.price,
          d.airline,
          d.flightNumbers ?? null,
          d.departTime,
          d.arriveTime ?? null,
          d.durationMin ?? null,
          d.stops ?? null,
          d.returnTime ?? null,
          d.returnAirline ?? null,
          layoverText(d.layovers),
          layoverText(d.returnLayovers),
        ),
    ),
    db
      .prepare(
        "UPDATE watches SET failures = 0, waiting_since = NULL, budget_notified = 0 WHERE id = ?",
      )
      .bind(watch.id),
  ]);
}

// מחזיר את מספר הכישלונות ברצף, או undefined אם האדם כבר עזב.
// בכישלון אי-זוגי מנסים שוב ב-retryAt. בזוגי מחכים לחיפוש המתוכנן.
export async function saveFailure(
  db: D1Database,
  watch: Watch,
  now: number,
  retryAt: number,
): Promise<number | undefined> {
  const row = await db
    .prepare(
      `UPDATE watches SET failures = failures + 1, waiting_since = NULL,
         next_search_at = CASE WHEN failures % 2 = 0 THEN MIN(next_search_at, ?2) ELSE next_search_at END
       WHERE id = ?1 RETURNING failures`,
    )
    .bind(watch.id, retryAt)
    .first<any>();
  if (!row) return undefined;
  await insertSearch(db, crypto.randomUUID(), watch, now, {
    outcome: "failed",
    deals: [],
  }).run();
  return row.failures;
}

export async function markBudgetPause(
  db: D1Database,
  id: number,
): Promise<void> {
  await db
    .prepare(
      "UPDATE watches SET budget_notified = 1, waiting_since = NULL WHERE id = ?",
    )
    .bind(id)
    .run();
}

// תאריך הטיסה הגיע: אין יותר חיפושים עד שייבחרו תאריכים חדשים
export async function stopSearching(
  db: D1Database,
  id: number,
): Promise<void> {
  await db
    .prepare(
      "UPDATE watches SET next_search_at = NULL, waiting_since = NULL WHERE id = ?",
    )
    .bind(id)
    .run();
}

export async function cleanUp(db: D1Database, now: number): Promise<void> {
  const twoDaysAgo = now - 48 * HOUR_MS;
  await db.batch([
    db.prepare("DELETE FROM updates WHERE received_at < ?").bind(twoDaysAgo),
    db
      .prepare("DELETE FROM senders WHERE minute < ? AND blocked_until < ?")
      .bind(Math.floor(twoDaysAgo / MINUTE_MS), now),
  ]);
}
