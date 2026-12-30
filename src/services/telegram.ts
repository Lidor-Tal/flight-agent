// ============================================================
//  telegram.ts — שליחת הודעות לטלגרם
// ============================================================

export class TelegramError extends Error {
  constructor(readonly status: number) {
    super(`Telegram failed: ${status}`);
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
    throw new TelegramError(res.status);
  }
}
