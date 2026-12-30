// ============================================================
//  webhook.ts — הודעה נכנסת מטלגרם
// ============================================================
// הבדיקות רצות לפי הסדר, ורק מי שעבר את כולן מגיע לפקודות.

import {
  HELP,
  canSearch,
  describeSettings,
  handleCommand,
} from "../bot/commands.js";
import { botMessages } from "../messages/botMessages.js";
import { sendTelegram } from "../services/telegram.js";
import * as db from "./db.js";
import { type Env, safeError } from "./env.js";
import { israelDate, nextScheduled } from "./schedule.js";

const MAX_BODY_BYTES = 64 * 1024;
const MAX_PER_MINUTE = 20;

// משווה בלי לגלות דרך זמן התגובה כמה תווים היו נכונים. סוד שלא הוגדר אף פעם לא תואם.
async function sameSecret(
  given: string | null | undefined,
  expected: string,
): Promise<boolean> {
  if (!given || !expected) return false;
  const digest = async (s: string) =>
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)),
    );
  const [a, b] = await Promise.all([digest(given), digest(expected)]);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export async function handleWebhook(
  request: Request,
  env: Env,
): Promise<Response> {
  // 1. שיטה וגודל. הנתיב כבר נבדק ב-index.ts
  if (request.method !== "POST") return new Response(null, { status: 405 });
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES)
    return new Response(null, { status: 413 });

  // 2. ההודעה באמת מטלגרם. נבדק לפני שקוראים את התוכן
  const secret = request.headers.get("x-telegram-bot-api-secret-token");
  if (!(await sameSecret(secret, env.WEBHOOK_SECRET)))
    return new Response(null, { status: 403 });

  const body = await request.text();
  if (body.length > MAX_BODY_BYTES) return new Response(null, { status: 413 });
  let update: any;
  try {
    update = JSON.parse(body);
  } catch {
    return new Response(null, { status: 400 });
  }

  // מכאן תמיד 200, אחרת טלגרם ישלח שוב ושוב את אותה הודעה
  const ok = new Response("ok");
  const chat = update?.message?.chat;
  const text = update?.message?.text;
  if (!Number.isInteger(update?.update_id) || !chat?.id) return ok;
  if (typeof text !== "string") return ok; // תמונה, הצטרפות לקבוצה וכדומה
  if (chat.type !== "private" && !text.startsWith("/")) return ok; // שיחה רגילה בקבוצה

  const chatId = String(chat.id);
  try {
    // 3. הודעה שכבר טופלה
    if (!(await db.claimUpdate(env.DB, update.update_id, Date.now()))) return ok;
    const reply = await answer(env, chatId, text, Date.now());
    if (reply) await sendTelegram(env.TELEGRAM_BOT_TOKEN, chatId, reply);
  } catch (err) {
    console.error("webhook failed:", safeError(err, env).replaceAll(chatId, "***"));
    await sendTelegram(
      env.TELEGRAM_BOT_TOKEN,
      chatId,
      botMessages.internalError,
    ).catch(() => {});
  }
  return ok;
}

// מחזיר את התשובה, או undefined כשלא עונים
async function answer(
  env: Env,
  chatId: string,
  text: string,
  now: number,
): Promise<string | undefined> {
  const sender = await db.countMessage(env.DB, chatId, now);

  // 5. קצב. נספר לפני בדיקת החברות, כדי שגם זרים לא יוכלו להציף
  if (sender.messages > MAX_PER_MINUTE)
    return sender.messages === MAX_PER_MINUTE + 1
      ? botMessages.tooFast
      : undefined;

  const watch = await db.getWatch(env.DB, chatId);
  const today = israelDate(now);

  // 4. מי שלא הצטרף יכול רק להצטרף
  if (!watch) return join(env, chatId, text, sender, now);

  // מי שכותב לנו כבר לא חוסם אותנו
  if (watch.paused) await db.setPaused(env.DB, chatId, false);

  // 6. ערכי הפקודה נבדקים בתוך handleCommand
  const result = handleCommand(text, watch.settings, today);
  switch (result.type) {
    case "reply":
      return result.reply;

    case "join":
      return `${botMessages.welcomeBack}\n\n${describeSettings(watch.settings)}`;

    case "update": {
      const next = watch.nextSearchAt ?? nextScheduled(now);
      await db.saveSettings(
        env.DB,
        chatId,
        watch.settings,
        result.settings,
        next,
      );
      return canSearch(result.settings)
        ? `${result.reply}\n\nהחיפוש הבא: ${israelDate(next)}\nלחיפוש עכשיו: /search`
        : result.reply;
    }

    case "search":
      if (watch.settings.departDate! <= today) return botMessages.tripDate;
      return (await db.requestSearch(env.DB, chatId, today, now))
        ? botMessages.searchStarted
        : botMessages.alreadySearched;

    case "status":
      return (
        describeSettings(watch.settings) +
        (watch.nextSearchAt
          ? `\n\nהחיפוש הבא: ${israelDate(watch.nextSearchAt)}`
          : "") +
        `\n\nמזהה הצ'אט: ${chatId}`
      );

    case "stop":
      await db.deleteWatch(env.DB, chatId);
      return botMessages.goodbye;
  }
}

async function join(
  env: Env,
  chatId: string,
  text: string,
  sender: db.Sender,
  now: number,
): Promise<string | undefined> {
  if (sender.blockedUntil > now) return undefined;

  const [command, code] = text.trim().split(/\s+/);
  if (command.split("@")[0].toLowerCase() !== "/start" || !code)
    return (await db.claimInviteNotice(env.DB, chatId))
      ? botMessages.byInvitation
      : undefined;

  if (!(await sameSecret(code, env.INVITE_CODE)))
    return (await db.recordWrongCode(env.DB, chatId, now))
      ? botMessages.blocked
      : botMessages.wrongCode;

  return (await db.addWatch(env.DB, chatId))
    ? `${botMessages.welcome}\n\n${HELP}`
    : botMessages.full;
}
