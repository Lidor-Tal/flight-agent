// ============================================================
//  index.ts — נקודת הכניסה של הבוט ב-Cloudflare
// ============================================================

import type { Env } from "./env.js";
import { runTick } from "./search.js";
import { handleWebhook } from "./webhook.js";

export default {
  // הודעה מטלגרם. כל כתובת אחרת לא קיימת
  async fetch(request: Request, env: Env): Promise<Response> {
    if (new URL(request.url).pathname !== "/telegram")
      return new Response(null, { status: 404 });
    return handleWebhook(request, env);
  },

  // כל דקה
  async scheduled(_event: unknown, env: Env): Promise<void> {
    await runTick(env, Date.now());
  },
};
