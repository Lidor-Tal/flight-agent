// ============================================================
//  search.ts — העבודה שרצה כל דקה
// ============================================================
// כל ריצה מטפלת באדם אחד לכל היותר, אז תקלה אצל אחד לא נוגעת באחרים.

import type { WatchSettings } from "../bot/commands.js";
import { filterDeals } from "../core/filters.js";
import { botMessages } from "../messages/botMessages.js";
import { buildMessage } from "../messages/flightMessage.js";
import { fetchIlsRate } from "../services/exchangeRate.js";
import {
  type SearchSettings,
  fetchReturnInfo,
  fetchSearchesLeft,
  searchFlights,
} from "../services/serpApi.js";
import { TelegramError, sendTelegram } from "../services/telegram.js";
import * as db from "./db.js";
import { type Env, safeError } from "./env.js";
import { israelDate, nextScheduled } from "./schedule.js";

const RESERVED_SEARCHES = 60; // שמורים למוניטור של ירח הדבש
const HOUR_MS = 3_600_000;

export async function runTick(env: Env, now: number): Promise<void> {
  const time = new Date(now);
  if (time.getUTCHours() === 3 && time.getUTCMinutes() === 0)
    await db.cleanUp(env.DB, now);

  for (const chatId of await db.claimLateWatches(env.DB, now))
    await sendTelegram(env.TELEGRAM_BOT_TOKEN, chatId, botMessages.late).catch(
      (err) => console.error("late notice failed:", safeError(err, env)),
    );

  const watch = await db.claimDueWatch(env.DB, now, nextScheduled(now));
  if (!watch) return;

  if (watch.settings.departDate! <= israelDate(now)) {
    await db.stopSearching(env.DB, watch.id);
    return send(env, watch, botMessages.tripDate);
  }

  let message: string | undefined;
  try {
    message = await search(env, watch, now);
  } catch (err) {
    console.error(`watch ${watch.id} search failed:`, safeError(err, env));
    const failures = await db.saveFailure(env.DB, watch, now, now + HOUR_MS);
    if (failures === undefined) return; // האדם עזב באמצע החיפוש
    if (failures === 3)
      await sendTelegram(
        env.TELEGRAM_BOT_TOKEN,
        env.OWNER_CHAT_ID,
        botMessages.ownerAlert(watch.id),
      ).catch((e) => console.error("owner alert failed:", safeError(e, env)));
    // כישלון ראשון נשאר בשקט, אלא אם האדם מחכה עכשיו לתשובה
    if (failures % 2 === 0) message = botMessages.failed;
    else if (watch.waitingSince) message = botMessages.failedWillRetry;
  }
  if (message) await send(env, watch, message);
}

// מחפש, שומר ומחזיר את ההודעה לאדם. לכל היותר 2 חיפושים מהמכסה.
async function search(
  env: Env,
  watch: db.Watch,
  now: number,
): Promise<string | undefined> {
  if ((await fetchSearchesLeft(env.SERPAPI_KEY)) <= RESERVED_SEARCHES) {
    await db.markBudgetPause(env.DB, watch.id);
    // מודיעים פעם אחת, או כשהאדם ביקש חיפוש עכשיו
    return watch.budgetNotified && !watch.waitingSince
      ? undefined
      : botMessages.budget;
  }

  const s = watch.settings;
  const settings = toSearchSettings(s);
  const { deals, typicalRange, googleUrl } = await searchFlights(
    env.SERPAPI_KEY,
    settings,
  );
  const matches = filterDeals(deals, {
    fromHour: 0,
    toHour: 23,
    maxPrice: Infinity,
    maxStops: s.maxStops,
    maxDurationMin: s.maxDurationHours && s.maxDurationHours * 60,
  })
    .filter((d) => typeof d.price === "number") // הצעה בלי מחיר לא שווה הודעה
    .sort((a, b) => a.price - b.price);

  if (matches.length === 0) {
    await db.saveResult(env.DB, watch, now, {
      outcome: deals.length === 0 ? "not_on_sale" : "no_match",
      typicalRange,
      googleUrl,
      deals: [],
    });
    return deals.length === 0 ? botMessages.notOnSale(s) : botMessages.noMatch(s);
  }

  const cheapest = matches[0];
  const [ret, ilsRate] = await Promise.all([
    // בלי פרטי החזור עדיין יש הודעה טובה, אז תקלה כאן לא מפילה את החיפוש
    cheapest.departureToken
      ? fetchReturnInfo(
          env.SERPAPI_KEY,
          settings,
          cheapest.departureToken,
        ).catch(() => undefined)
      : undefined,
    fetchIlsRate(),
  ]);
  cheapest.returnTime = ret?.time;
  cheapest.returnAirline = ret?.airline;
  cheapest.returnLayovers = ret?.layovers;

  await db.saveResult(env.DB, watch, now, {
    outcome: "found",
    typicalRange,
    ilsRate: ilsRate?.rate,
    googleUrl,
    deals: matches,
  });
  return buildMessage(
    cheapest,
    s.origin,
    s.destination!,
    s.adults,
    s.targetPrice,
    undefined,
    ilsRate,
    typicalRange,
  );
}

function toSearchSettings(s: WatchSettings): SearchSettings {
  return {
    origin: s.origin,
    destination: s.destination!,
    departDate: s.departDate!,
    returnDate: s.returnDate!,
    adults: s.adults,
    departFromHour: 0,
    departToHour: 23,
    returnFromHour: 0,
    returnToHour: 23,
    maxStops: s.maxStops,
  };
}

async function send(env: Env, watch: db.Watch, text: string): Promise<void> {
  try {
    await sendTelegram(env.TELEGRAM_BOT_TOKEN, watch.chatId, text);
  } catch (err) {
    console.error(`watch ${watch.id} send failed:`, safeError(err, env));
    // 403 = האדם חסם את הבוט. עוצרים כדי לא לבזבז חיפושים, עד שיכתוב שוב
    if (err instanceof TelegramError && err.status === 403)
      await db.setPaused(env.DB, watch.chatId, true);
  }
}
