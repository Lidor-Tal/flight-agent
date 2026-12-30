// ============================================================
//  worker.test.ts — הבוט מקצה לקצה, על מסד נתונים אמיתי מקומי
// ============================================================
// D1 רץ במחשב, בזיכרון. SerpApi וטלגרם מזויפים, אז אין עלות ואין הודעות אמיתיות.

import { readFileSync } from "node:fs";
import {
  describe, it, expect, vi, beforeAll, afterAll, beforeEach, afterEach,
} from "vitest";
import { getPlatformProxy } from "wrangler";
import outbound from "../services/__fixtures__/outbound.json";
import returnFlights from "../services/__fixtures__/return.json";
import { botMessages } from "../messages/botMessages.js";
import type { Env } from "./env.js";
import worker from "./index.js";

const OWNER = "900000001";
const CODE = "invite-code-for-tests";
let proxy: Awaited<ReturnType<typeof getPlatformProxy<Env>>>;
let env: Env;

// מה ששירותי החוץ עונים. כל בדיקה משנה מה שצריך לה
let left: number;
let flights: () => Response;
let telegramStatus: number;
let sent: { chat: string; text: string }[];
let serpCalls: string[];
let logs: string[];

const T0 = Date.parse("2026-12-31T12:00:00Z"); // חמישי
const MIN = 60_000;
const at = (ms: number) => vi.setSystemTime(ms);

beforeAll(async () => {
  proxy = await getPlatformProxy<Env>({ persist: false, remoteBindings: false });
  env = {
    DB: proxy.env.DB,
    SERPAPI_KEY: "serp-key-secret",
    TELEGRAM_BOT_TOKEN: "bot-token-secret",
    WEBHOOK_SECRET: "webhook-secret",
    INVITE_CODE: CODE,
    OWNER_CHAT_ID: OWNER,
  };
  const sql = readFileSync("migrations/0001_init.sql", "utf8").replace(/--.*$/gm, "");
  await env.DB.batch(
    sql.split(";").map((s) => s.trim()).filter(Boolean).map((s) => env.DB.prepare(s)),
  );
}, 30_000);
afterAll(() => proxy.dispose());

beforeEach(async () => {
  await env.DB.batch(
    ["watches", "searches", "offers", "updates", "senders"].map((t) =>
      env.DB.prepare(`DELETE FROM ${t}`),
    ),
  );
  vi.useFakeTimers({ toFake: ["Date"] });
  at(T0);
  left = 200;
  flights = () => Response.json(outbound);
  telegramStatus = 200;
  sent = [];
  serpCalls = [];
  logs = [];
  vi.spyOn(console, "error").mockImplementation((...a) => {
    logs.push(a.join(" "));
  });
  vi.stubGlobal("fetch", async (input: URL | string, init?: RequestInit) => {
    const url = String(input);
    if (url.includes("api.telegram.org")) {
      const body = JSON.parse(String(init!.body));
      if (telegramStatus === 200) sent.push({ chat: body.chat_id, text: body.text });
      return new Response("{}", { status: telegramStatus });
    }
    if (url.includes("account.json")) return Response.json({ total_searches_left: left });
    if (url.includes("frankfurter")) return Response.json({ date: "2026-12-31", rates: { ILS: 3.7 } });
    if (url.includes("serpapi.com/search")) {
      serpCalls.push(url);
      return url.includes("departure_token") ? Response.json(returnFlights) : flights();
    }
    throw new Error("unexpected fetch " + url);
  });
});
afterEach(() => {
  // אף בדיקה לא מדליפה מפתח או chat ID ללוג
  for (const line of logs)
    for (const secret of ["serp-key-secret", "bot-token-secret", CODE, "webhook-secret", "7001", OWNER])
      expect(line).not.toContain(secret);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

let updateId = 1;
function post(body: unknown, headers: Record<string, string> = {}, method = "POST") {
  return worker.fetch(
    new Request("https://bot.example/telegram", {
      method,
      headers: { "x-telegram-bot-api-secret-token": "webhook-secret", ...headers },
      body: method === "GET" ? undefined : typeof body === "string" ? body : JSON.stringify(body),
    }),
    env,
  );
}
const message = (chat: string, text: string, id = updateId++, type = "private") => ({
  update_id: id,
  message: { chat: { id: Number(chat), type }, text },
});
// שולח הודעה ומחזיר את התשובות שהגיעו בעקבותיה
async function say(chat: string, text: string): Promise<string[]> {
  const from = sent.length;
  expect((await post(message(chat, text))).status).toBe(200);
  return sent.slice(from).map((m) => m.text);
}
const tick = () => worker.scheduled({}, env);
async function setUp(chat: string, to = "BKK") {
  await say(chat, `/start ${CODE}`);
  await say(chat, `/to ${to}`);
  await say(chat, "/dates 2027-09-23 2027-10-15");
  await say(chat, "/people 2");
  await say(chat, "/stops 1");
}
const count = async (table: string) =>
  (await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<{ n: number }>())!.n;
const watchRow = (chat: string) =>
  env.DB.prepare("SELECT * FROM watches WHERE chat_id = ?").bind(chat).first<any>();

const A = "7001";
const B = "7002";

describe("בדיקות הכניסה", () => {
  it("נתיב, שיטה, גודל, סוד ותוכן שגויים נדחים, ושום דבר לא נשמר", async () => {
    const other = await worker.fetch(new Request("https://bot.example/"), env);
    expect(other.status).toBe(404);
    expect((await post("", {}, "GET")).status).toBe(405);
    expect((await post("x".repeat(65 * 1024))).status).toBe(413);
    expect((await post(message(A, "/help"), { "x-telegram-bot-api-secret-token": "wrong" })).status).toBe(403);
    expect((await post("not json")).status).toBe(400);
    expect(await count("updates")).toBe(0);
    expect(sent).toEqual([]);
  });

  it("בלי סוד שהוגדר ב-Cloudflare, אף הודעה לא עוברת", async () => {
    const res = await worker.fetch(
      new Request("https://bot.example/telegram", {
        method: "POST",
        headers: { "x-telegram-bot-api-secret-token": "" },
        body: "{}",
      }),
      { ...env, WEBHOOK_SECRET: "" },
    );
    expect(res.status).toBe(403);
  });

  it("אותה הודעה פעמיים מטופלת פעם אחת", async () => {
    const m = message(A, `/start ${CODE}`);
    await post(m);
    await post(m);
    expect(sent).toHaveLength(1);
  });

  it("הודעות בלי טקסט ושיחה רגילה בקבוצה לא מקבלות תשובה", async () => {
    await post({ update_id: updateId++, message: { chat: { id: 1, type: "private" } } });
    await post({ update_id: updateId++ });
    await post(message("-55", "מה נשמע", updateId++, "group"));
    expect(sent).toEqual([]);
  });
});

describe("הצטרפות", () => {
  it("זר מקבל תשובה אחת בלבד, ולא יכול להפעיל פקודות", async () => {
    expect(await say(A, "/to BKK")).toEqual([botMessages.byInvitation]);
    expect(await say(A, "/search")).toEqual([]);
    expect(await count("watches")).toBe(0);
  });

  it("קוד נכון מצרף, וקוד שגוי לא", async () => {
    expect(await say(A, "/start nope")).toEqual([botMessages.wrongCode]);
    expect((await say(A, `/start ${CODE}`))[0]).toContain(botMessages.welcome);
    expect(await count("watches")).toBe(1);
  });

  it("חמישה קודים שגויים חוסמים לשעה, גם עם הקוד הנכון", async () => {
    for (let i = 0; i < 4; i++) expect(await say(A, "/start nope")).toEqual([botMessages.wrongCode]);
    expect(await say(A, "/start nope")).toEqual([botMessages.blocked]);
    expect(await say(A, `/start ${CODE}`)).toEqual([]);
    at(T0 + 61 * MIN);
    expect((await say(A, `/start ${CODE}`))[0]).toContain(botMessages.welcome);
  });

  it("האדם התשיעי לא נכנס, גם כשכולם מצטרפים יחד", async () => {
    await Promise.all(Array.from({ length: 9 }, (_, i) => post(message(String(8000 + i), `/start ${CODE}`))));
    expect(await count("watches")).toBe(8);
    expect(sent.filter((m) => m.text === botMessages.full)).toHaveLength(1);
  });

  it("יותר מ-20 הודעות בדקה: אזהרה אחת ואז שקט, ובדקה הבאה חוזר", async () => {
    await say(A, `/start ${CODE}`);
    for (let i = 0; i < 19; i++) expect(await say(A, "/help")).toHaveLength(1);
    expect(await say(A, "/help")).toEqual([botMessages.tooFast]);
    expect(await say(A, "/help")).toEqual([]);
    at(T0 + MIN);
    expect(await say(A, "/help")).toHaveLength(1);
  });
});

describe("הפרדה בין אנשים", () => {
  it("כל אחד רואה ומשנה רק את שלו", async () => {
    await setUp(A, "BKK");
    await setUp(B, "ATH");
    await say(B, "/price 300");
    expect((await say(A, "/status"))[0]).toContain("BKK");
    expect((await say(A, "/status"))[0]).not.toContain("300");
    expect((await say(B, "/status"))[0]).toContain("ATH");
  });

  it("/stop yes מוחק הכול, ורק של מי שביקש", async () => {
    await setUp(A);
    await setUp(B);
    for (const chat of [A, B]) {
      await say(chat, "/search");
      await tick();
    }
    const offersBefore = await count("offers");
    expect(offersBefore).toBe(6);
    await say(A, "/stop");
    expect(await watchRow(A)).not.toBeNull();
    expect(await say(A, "/stop yes")).toEqual([botMessages.goodbye]);
    expect(await watchRow(A)).toBeNull();
    expect(await watchRow(B)).not.toBeNull();
    expect(await count("searches")).toBe(1);
    expect(await count("offers")).toBe(3);
  });

  it("שתי פקודות שמגיעות יחד נשמרות שתיהן", async () => {
    await say(A, `/start ${CODE}`);
    await Promise.all([post(message(A, "/to BKK")), post(message(A, "/dates 2027-09-23 2027-10-15"))]);
    const row = await watchRow(A);
    expect(row).toMatchObject({ destination: "BKK", depart_date: "2027-09-23" });
    expect(row.next_search_at).not.toBeNull();
  });
});

describe("חיפוש", () => {
  it("מתחיל רק כשיש יעד ותאריכים, ורץ לבד ביום ראשון ב-07:00 UTC", async () => {
    await say(A, `/start ${CODE}`);
    await say(A, "/to BKK");
    expect((await watchRow(A)).next_search_at).toBeNull();
    expect((await say(A, "/dates 2027-09-23 2027-10-15"))[0]).toContain("החיפוש הבא: 2027-01-03");
    await say(A, "/stops 1");

    at(Date.parse("2027-01-03T06:59:00Z"));
    await tick();
    expect(serpCalls).toHaveLength(0);
    at(Date.parse("2027-01-03T07:00:00Z"));
    await tick();
    await tick(); // אותה דקה שוב: לא מחפש פעמיים
    expect(serpCalls).toHaveLength(2);
    expect((await watchRow(A)).next_search_at).toBe(Date.parse("2027-01-06T07:00:00Z"));
  });

  it("/search: אישור מיד, תוצאה מלאה, ופעם אחת ביום", async () => {
    await setUp(A);
    expect(await say(A, "/search")).toEqual([botMessages.searchStarted]);
    expect(await say(A, "/search")).toEqual([botMessages.alreadySearched]);
    await tick();
    const text = sent.at(-1)!.text;
    for (const part of ["הזולה ביותר כרגע", "1768 EUR (₪6,542)", "Austrian", "חזור: ITA", "1700–2600", "המתנה: 2ש 10ד", "המתנה: 3ש 35ד"])
      expect(text).toContain(part);
    expect(new URL(serpCalls[0]).searchParams.get("adults")).toBe("2");
    expect(await env.DB.prepare("SELECT outcome, typical_high, ils_rate FROM searches").first()).toEqual({
      outcome: "found", typical_high: 2600, ils_rate: 3.7,
    });
    expect(
      await env.DB.prepare("SELECT flight_numbers, arrive_time, return_airline, layovers, return_layovers FROM offers ORDER BY price LIMIT 1").first(),
    ).toEqual({ flight_numbers: "OS 82, OS 7", arrive_time: "2027-09-24 14:50", return_airline: "ITA", layovers: "VIE 130", return_layovers: "FCO 215" });

    at(T0 + 24 * 60 * MIN);
    expect(await say(A, "/search")).toEqual([botMessages.searchStarted]);
  });

  it("מחיר מתחת ליעד מקבל כותרת של דיל", async () => {
    await setUp(A);
    await say(A, "/price 1800");
    await say(A, "/search");
    await tick();
    expect(sent.at(-1)!.text).toContain("נמצאה טיסה טובה");
  });

  it("אין התאמה, ואין טיסות בכלל: הודעות שונות וחיפוש אחד בלבד", async () => {
    await setUp(A);
    await say(A, "/duration 5");
    await say(A, "/search");
    await tick();
    expect(sent.at(-1)!.text).toContain("עוד לא מצאנו");
    await setUp(B);
    flights = () => Response.json({});
    await say(B, "/search");
    await tick();
    expect(sent.at(-1)!.text).toContain("עדיין לא פורסמו");
    expect(serpCalls).toHaveLength(2);
  });

  it("כל ריצה מטפלת באדם אחד, לפי התור", async () => {
    await setUp(A);
    await setUp(B);
    await say(A, "/search");
    at(T0 + 1000);
    await say(B, "/search");
    sent = [];
    await tick();
    expect(sent.map((m) => m.chat)).toEqual([A]);
    await tick();
    expect(sent.map((m) => m.chat)).toEqual([A, B]);
  });

  it("כשתאריך הטיסה מגיע החיפוש נעצר, ותאריכים חדשים מחזירים אותו", async () => {
    await setUp(A);
    at(Date.parse("2027-09-23T07:00:00Z"));
    await tick();
    expect(sent.at(-1)!.text).toBe(botMessages.tripDate);
    expect(serpCalls).toHaveLength(0);
    expect((await watchRow(A)).next_search_at).toBeNull();
    expect(await say(A, "/search")).toEqual([botMessages.tripDate]);
    await say(A, "/dates 2027-12-01 2027-12-10");
    expect((await watchRow(A)).next_search_at).not.toBeNull();
  });
});

describe("מכסה", () => {
  it.each([[60], [0]])("נשארו %i: לא מחפש ומודיע פעם אחת", async (n) => {
    await setUp(A);
    left = n;
    sent = [];
    at(Date.parse("2027-01-03T07:00:00Z"));
    await tick();
    at(Date.parse("2027-01-06T07:00:00Z"));
    await tick();
    expect(sent.map((m) => m.text)).toEqual([botMessages.budget]);
    expect(serpCalls).toHaveLength(0);
  });

  it("נשארו 61: מחפש", async () => {
    await setUp(A);
    left = 61;
    await say(A, "/search");
    await tick();
    expect(serpCalls).toHaveLength(2);
  });
});

describe("תקלות", () => {
  const boom = () => new Response("boom serp-key-secret", { status: 500 });

  it("כישלון: ניסיון נוסף אחרי שעה, אז הודעה, ובשלישי גם התראה לבעלים", async () => {
    await setUp(A);
    flights = boom;
    sent = [];
    const sunday = Date.parse("2027-01-03T07:00:00Z");
    at(sunday);
    await tick();
    expect(sent).toEqual([]); // הראשון בשקט
    at(sunday + 59 * MIN);
    await tick();
    expect(serpCalls).toHaveLength(1);
    at(sunday + 60 * MIN);
    await tick();
    expect(sent).toEqual([{ chat: A, text: botMessages.failed }]);
    at(sunday + 120 * MIN);
    await tick();
    expect(serpCalls).toHaveLength(2); // אין ניסיון שלישי באותו יום

    at(Date.parse("2027-01-06T07:00:00Z"));
    await tick();
    expect(sent.at(-1)!.chat).toBe(OWNER);
    expect(logs.length).toBeGreaterThan(0);

    flights = () => Response.json(outbound);
    at(Date.parse("2027-01-06T08:00:00Z"));
    await tick();
    expect((await watchRow(A)).failures).toBe(0);
  });

  it("מי שמחכה ל-/search שומע מיד שנכשל", async () => {
    await setUp(A);
    flights = boom;
    await say(A, "/search");
    await tick();
    expect(sent.at(-1)!.text).toBe(botMessages.failedWillRetry);
  });

  it("חיפוש שאבד: אחרי 5 דקות הודעה אחת, והוא חוזר לתור", async () => {
    await setUp(A);
    await say(A, "/search");
    // מדמה קריסה: החיפוש נלקח מהתור, ולא הסתיים
    await env.DB.prepare("UPDATE watches SET next_search_at = ?").bind(T0 + 3 * 24 * 60 * MIN).run();
    sent = [];
    at(T0 + 4 * MIN);
    await tick();
    expect(sent).toEqual([]);
    at(T0 + 5 * MIN);
    await tick();
    await tick();
    expect(sent).toHaveLength(2);
    expect(sent[0].text).toBe(botMessages.late);
    expect(sent[1].text).toContain("1768");
  });

  it("מי שחסם את הבוט לא מבזבז חיפושים, וחוזר כשהוא כותב", async () => {
    await setUp(A);
    await say(A, "/search");
    telegramStatus = 403;
    await tick();
    expect((await watchRow(A)).paused).toBe(1);
    const calls = serpCalls.length;
    at(Date.parse("2027-01-03T07:00:00Z"));
    await tick();
    expect(serpCalls).toHaveLength(calls);
    telegramStatus = 200;
    expect((await say(A, "/start"))[0]).toContain(botMessages.welcomeBack);
    expect((await watchRow(A)).paused).toBe(0);
  });

  it("מי שעזב באמצע החיפוש לא מקבל הודעה, ושום דבר לא נשאר", async () => {
    await setUp(A);
    await say(A, "/search");
    sent = [];
    flights = (() => {
      const left = env.DB.prepare("DELETE FROM watches").run();
      return left.then(() => Response.json(outbound));
    }) as unknown as () => Response;
    await tick();
    expect(sent).toEqual([]);
    expect(await count("searches")).toBe(0);
    expect(await count("offers")).toBe(0);
  });

  it("הניקוי היומי מוחק רק רשומות ישנות", async () => {
    await say(A, "/help");
    at(Date.parse("2027-01-03T02:00:00Z"));
    await say(B, "/help");
    at(Date.parse("2027-01-03T03:00:00Z"));
    await tick();
    expect(await count("updates")).toBe(1);
    expect(await count("senders")).toBe(1);
  });
});
