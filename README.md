# Flight Agent

A scheduled agent that checks round-trip flight prices and reports to Telegram.
It queries Google Flights through SerpApi, filters by departure hour, stops and
flight duration, and sends the cheapest match to one or more chats.

It reports on every run, not only when there is a deal, so you also learn what
the going price is. It runs on GitHub Actions, with no server to maintain.

TypeScript on Node, one runtime dependency.

## What you get in Telegram

| Message | Meaning |
| --- | --- |
| ✈️ Good flight found | The cheapest match is at or below your target price |
| 📊 Cheapest right now | The cheapest match is above your target price |
| 🔎 No exact match yet | Flights exist, but none passed the hour, stops and duration filters |
| 🔎 No flights published yet | The search worked, but no destination returned any flights |
| ⏳ Couldn't check prices this time | The search for that destination failed. The reason is in the run's log |
| ⚠️ Bot error | The run crashed |

The messages themselves are in Hebrew. Price messages include the airline,
departure time, stops and duration of the outbound flight, the return flight
when available, the group price, an approximate price per person, and how far
the flight is below the average of that run's matching results. Prices are in
euros and shekels, using a daily reference rate from Frankfurter. If the rate is
unavailable, the message is sent in euros only.

## Scheduling

Each trip has its own workflow in `.github/workflows/`, with its route, dates
and filters set as environment variables.

| Workflow | Route | Schedule |
| --- | --- | --- |
| `check-flights-honeymoon.yml` | TLV ⇄ BKK, 2 adults, up to 1 stop, up to 18 hours outbound | Every other day (odd dates), 06:17 UTC |

The agent handles one pair of dates per run. To compare several date windows,
the honeymoon workflow uses a GitHub Actions matrix that runs the agent once per
window. Each window sends its own message.

### Setting up your own copy

1. Fork the repository and enable workflows in the **Actions** tab.
2. Under **Settings → Secrets and variables → Actions**, add `SERPAPI_KEY`,
   `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID`.
3. Copy the honeymoon workflow to `check-flights-<trip>.yml`, change its name,
   dates, schedule and settings, and delete the original.
4. Push to `main`, then use **Run workflow** in the Actions tab to test it.

A green check in Actions does not prove the search worked, because the agent
carries on when a search fails. Look for a Telegram message with a price, not a
⏳ one.

Delete a trip's workflow once its dates have passed, or it keeps using searches.

### SerpApi quota

The free plan allows 250 searches a month, shared by every workflow using the
same key. Work out the total before choosing a schedule:

```
searches per month = destinations × date windows × 2 × runs per month
```

The 2 covers the outbound search and the return lookup. The honeymoon monitor
uses up to 12 searches per run, about 186 a month. Manual and local runs count too.

## Running it locally

Needs Node 22.12 or later (24 recommended).

```bash
npm install
cp .env.example .env    # then fill in the values below
npm start
```

This runs a real search and sends real Telegram messages.

### Configuration

| Variable | Required | Default | Notes |
| --- | --- | --- | --- |
| `SERPAPI_KEY` | yes | | From serpapi.com/manage-api-key |
| `TELEGRAM_BOT_TOKEN` | yes | | From @BotFather |
| `TELEGRAM_CHAT_ID` | yes | | One ID, or several separated by commas |
| `ORIGIN` | no | `TLV` | Airport code |
| `DESTINATIONS` | no | `KGS` | One code, or several separated by commas |
| `DEPART_DATE` | no | `2026-09-03` | Set this, the default is in the past |
| `RETURN_DATE` | no | `2026-09-06` | Set this, the default is in the past |
| `DEPART_FROM_HOUR` | no | `1` | Outbound departure window, 24h |
| `DEPART_TO_HOUR` | no | `12` | |
| `RETURN_FROM_HOUR` | no | `13` | Return departure window, 24h |
| `RETURN_TO_HOUR` | no | `22` | |
| `MAX_PRICE_EUR` | no | `1400` | Target price for the whole group. Flights above it are still reported, and labelled as above target |
| `ADULTS` | no | `1` | Sent to SerpApi, so the price covers the group |
| `NONSTOP_ONLY` | no | `true` | `false` allows connections. Ignored when `MAX_STOPS` is set |
| `MAX_STOPS` | no | | `0` is nonstop, `1` is up to one stop, `2` is up to two |
| `MAX_DURATION_HOURS` | no | | Longest outbound flight allowed, including layovers, in whole hours |

### Getting the Telegram chat ID

Send any message to your bot first, otherwise it cannot write back. Then open:

```
https://api.telegram.org/bot<TOKEN>/getUpdates
```

and look for `"chat":{"id":...}` in the response.

## How it is built

```
src/
  core/       types and filtering, no network
  services/   SerpApi, exchange rate, Telegram
  messages/   message text
  monitor/    the scheduled agent, run by GitHub Actions
  bot/        Telegram bot commands
  worker/     the bot on Cloudflare: security checks, schedule, database
migrations/   database tables
wrangler.jsonc  Cloudflare settings, no keys
```

The bot is built and tested locally, but not live yet. Tests sit next to the file
they cover.

Only `monitor/` and `worker/` read keys and settings. Everything else takes its
inputs as arguments, so it can be tested in isolation and shared with the bot.

For each destination the monitor makes an outbound search, then a second call for
the return leg of the cheapest match only. A failed destination or recipient does
not stop the rest. If nobody receives a message, the run is marked as failed.

## Tests

Vitest cases cover the search requests, reading real SerpApi responses, the
filters, the message format, the exchange rate, the Telegram call, and the bot from
incoming message to saved result, including failure paths. The bot tests use a
real local database. Nothing calls an outside service.

```bash
npm test
```

## Troubleshooting

| Problem | Cause |
| --- | --- |
| `command not found: npm` | Node is not installed |
| `SerpApi failed (...): 401` | Wrong `SERPAPI_KEY` |
| `SerpApi failed (...): 429` | The monthly searches are probably used up |
| No Telegram message arrives | You never sent a first message to the bot, or the token or chat ID is wrong |
| Always "no exact match" | Widen the hour window, or raise `MAX_STOPS` or `MAX_DURATION_HOURS` |
| Always "no flights published" | The dates may be past, or too far ahead to be on sale |
