import type { D1Database } from "@cloudflare/workers-types";

// מה ש-Cloudflare מעביר לבוט בכל קריאה. המפתחות שמורים רק שם.
export interface Env {
  DB: D1Database;
  SERPAPI_KEY: string;
  TELEGRAM_BOT_TOKEN: string;
  WEBHOOK_SECRET: string; // טלגרם שולח אותו בכל הודעה, וכך יודעים שהיא באמת משם
  INVITE_CODE: string;
  OWNER_CHAT_ID: string; // מקבל התראה כשחיפוש נכשל שוב ושוב
}

// שגיאה לתיעוד בלוג, בלי מפתחות. הודעות שגיאה של רשת עלולות לכלול כתובת מלאה.
export function safeError(err: unknown, env: Env): string {
  let text = err instanceof Error ? err.message : String(err);
  for (const secret of [
    env.SERPAPI_KEY,
    env.TELEGRAM_BOT_TOKEN,
    env.WEBHOOK_SECRET,
    env.INVITE_CODE,
    env.OWNER_CHAT_ID,
  ])
    if (secret) text = text.replaceAll(secret, "***");
  return text.slice(0, 300);
}
