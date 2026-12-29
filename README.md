# Flight Agent

A scheduled agent that watches flight prices and sends a Telegram alert when a
matching deal shows up. It queries Google Flights through SerpApi, filters by
departure hour and price, and delivers to one or more chats.

TypeScript on Node, one runtime dependency.

## How it is built

`src/flightLogic.ts` holds the pure logic: deal filtering and message building.
These functions take their inputs as arguments instead of reading the
environment, so the tests can run them in isolation and stub `fetch` rather
than calling Telegram for real. That separation is the reason the file exists.

`src/index.ts` holds the side effects: config loading and validation, the two
SerpApi calls (an outbound search, then a second call carrying the departure
token to resolve the return leg), and delivery. A failed send to one recipient
does not stop the rest.

Several destinations can be watched in one run, and several chat IDs can
receive the alert.

## Tests

Seven Vitest cases covering the hour and price filtering, the message format,
and the Telegram call including its failure path.

```bash
npm test
```

## Scheduling

Two GitHub Actions workflows in `.github/workflows/` run the agent on a cron
schedule, with API keys held in GitHub Secrets. Each workflow carries its own
route, dates and price window as environment variables, so the two monitors run
independently.

## Running it locally

Needs Node 20 or later.

```bash
npm install
cp .env.example .env    # then fill in the values below
npm start
```

A run searches, filters, and sends a Telegram message if something matches.
If nothing matches it reports that in the terminal and sends nothing.

### Configuration

| Variable | Required | Default | Notes |
| --- | --- | --- | --- |
| `SERPAPI_KEY` | yes | | From serpapi.com/manage-api-key |
| `TELEGRAM_BOT_TOKEN` | yes | | From @BotFather |
| `TELEGRAM_CHAT_ID` | yes | | One ID, or several separated by commas |
| `ORIGIN` | no | `TLV` | Airport code |
| `DESTINATIONS` | no | `KGS` | One code, or several separated by commas |
| `DEPART_DATE` | no | `2026-09-03` | |
| `RETURN_DATE` | no | `2026-09-06` | |
| `DEPART_FROM_HOUR` | no | `1` | Outbound departure window, 24h |
| `DEPART_TO_HOUR` | no | `12` | |
| `RETURN_FROM_HOUR` | no | `13` | Return departure window, 24h |
| `RETURN_TO_HOUR` | no | `22` | |
| `MAX_PRICE_EUR` | no | `1400` | Total for the whole booking |
| `ADULTS` | no | `1` | Sent to SerpApi, so the price covers the group |
| `NONSTOP_ONLY` | no | `true` | `false` allows connections |

### Getting the Telegram chat ID

Send any message to your bot first, otherwise it cannot write back. Then open:

```
https://api.telegram.org/bot<TOKEN>/getUpdates
```

and look for `"chat":{"id":...}` in the response.

## Troubleshooting

| Problem | Cause |
| --- | --- |
| `command not found: npm` | Node is not installed |
| `SerpApi failed: 401` | Wrong `SERPAPI_KEY` |
| `SerpApi failed: 429` | SerpApi's 100 free monthly searches are used up |
| No Telegram message arrives | You never sent a first message to the bot |
| Never finds a flight | Raise `MAX_PRICE_EUR` or widen the hour window |
