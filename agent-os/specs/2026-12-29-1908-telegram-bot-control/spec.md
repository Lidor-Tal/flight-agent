# Personal Flight Bot: Telegram, Flight Page and Smart Ranking

Status: **approved 2026-12-29.** Part A is built. Next: Phase 1, one step at a time

## Goal

1. Prices show in euros and shekels, using a daily exchange rate.
2. People join the bot by message, and each sets their own flight search.
3. Each person has a private page with their best flights and price history.

A personal system for the owner and a few invited people, not a public product.

| Phase | Delivers |
| --- | --- |
| 0 | Shekel prices, clear failure message, return flight that fits the price. **Built** |
| 1 | Telegram bot, invites, search budget, saving results (Part B) |
| 2 | Flight page and smart ranking (Part C) |
| Later | A second price source. Needs research, not specified here |

## Part A: Shekel prices

Applies to every price message, including the honeymoon monitor.

```
💰 מחיר הלוך-חזור ל-2 נוסעים: 1100 EUR (₪3,893)
👤 בערך לכל אחד: ~550 EUR (₪1,947)
💱 שער יומי: 1 EUR = 3.54 ₪ (2026-12-29)
```

- Rate source: Frankfurter (`api.frankfurter.dev`), free, no key. Fetched on every run
- Shekels also appear next to the run average and the target price
- The rate is a reference rate, updated on working days. A card or airline will charge slightly differently
- If the rate can't be fetched, the message is sent in euros only
- Target prices are still set in euros

## Part B: Bot commands

| Command | Does |
| --- | --- |
| `/start <code>` | Join. The code comes from an invite link you share |
| `/stop` | Leave, and delete that person's data |
| `/status` | Show current settings, next search and searches left this month |
| `/from TLV` | Origin. Default TLV |
| `/to BKK` | Destination, one airport |
| `/dates 2027-09-01 2027-09-23` | Departure and return |
| `/price 1100` | Target price in euros for the whole group |
| `/people 2` | Passengers. Default 1 |
| `/stops 1` | Maximum stops. Default 0 |
| `/duration 18` | Longest outbound flight in hours. `/duration off` removes it |
| `/search` | Search now, once a day per person |
| `/help` | List the commands |

- Replies are in Hebrew and arrive within seconds. `/search` results follow within a few minutes
- Searching starts once destination and dates are set
- No match is not an error: the reply is friendly and says the search continues. A real failure says prices couldn't be checked this time
- Invalid input changes nothing and gets a reply with a correct example
- After the departure date passes, searches stop and the person is told
- One watch per person: one route and one pair of dates
- A group chat counts as one person. Anyone in the group can change its search

## Search budget

SerpApi's free plan now lists 250 searches a month and 50 an hour. Our docs say 100, so the actual allowance on this account is checked first.

| Use | Searches a month |
| --- | --- |
| Honeymoon monitor | ~52 |
| 8 people × 2 automatic searches a week × 2 calls | ~139 |
| Left for `/search` | ~59 |

- Maximum 8 people. If the account allows only 100, this drops to 2
- Before each bot search, SerpApi's free account endpoint is checked. Bot searches pause when 60 or fewer remain, which protects the honeymoon monitor

## How it works

```
Telegram message ──> Cloudflare Worker ──> D1 database (settings per person)
Every minute ──────> Worker takes one person who is due
                       └─> SerpApi ──> filter + message ──> Telegram
```

- The Worker and D1 run on Cloudflare's free plan
- `/search` only marks the person as due. The every-minute job does the searching, one person at a time, which fits the free plan's limits
- The next search time is saved before searching, so a failure can't repeat and burn searches
- The honeymoon monitor stays on GitHub Actions
- Existing filtering and message code is reused, not copied

### Saved from Phase 1

History can't be collected afterwards, so every bot search saves its matching flights even before the page exists:

- Time of search, source (`serpapi`), price, currency
- Outbound airline, flight number, departure, landing, duration and stops
- Return flight, for the one offer where it was looked up
- Whether the search succeeded, so a failure isn't mistaken for "no flights"

### Privacy and security

- The repo is public: no chat IDs, invite codes or personal trips are stored in it
- Joining needs the invite code, so strangers can't use up the searches
- Only requests carrying Telegram's webhook secret are accepted
- Stored per person: chat ID, search settings, search times and search results. `/stop` deletes all of it

## Part C: Flight page and smart ranking

The Telegram message stays short and links to the person's page.

**The page shows:**

- Up to three best flights from the latest search, each with a short reason: "€100 more, but 6 hours shorter"
- Up to three good finds from earlier searches, marked with the date found, since they may be gone
- A price graph and the search history
- Prices in euros and shekels, and a button to Google Flights

**Access:** a long random link per watch, view only, no login. Anyone with the link can see the page, so it shows no name or chat ID and asks search engines not to index it. Served by the same Worker.

**Ranking:** a plain formula, no AI, that turns everything into money. Lowest wins:

```
true cost = price
          + people × outbound hours × hour value
          + people × trip days lost × day value
```

- Days lost: nights between departure and landing dates, plus one if landing after 16:00 local time
- Stops count through the hours they add
- `/style` sets the values. These are starting guesses, to be tuned on real results:

| `/style` | Hour value | Day value |
| --- | --- | --- |
| `cheap` | €5 | €20 |
| `balanced` (default) | €10 | €40 |
| `comfort` | €20 | €80 |

- The first version ranks by the outbound flight only. Return details are fetched for the top flight alone, which keeps it at 2 searches. Doing it for all three would take 4
- A flight missing its duration or landing time is still shown, ranked after complete ones

## Tasks

### Phase 1

1. ~~**Shekel prices**~~ Done, with the two Phase 0 fixes
2. **Check the SerpApi allowance** and correct "100" in the README, roadmap and `serpapi-quota` standard
3. **Move SerpApi calls** from `src/index.ts` to `src/serpApi.ts`, taking settings as arguments. No behaviour change
4. **Commands.** Parsing and validation as pure functions, with tests
5. **Worker.** Webhook, D1 tables, every-minute job, search limits, saving results, tests
6. **Deploy and test live** (needs you, see below)
7. **Docs.** README, tech stack, roadmap

### Phase 2

8. **Ranking.** Pure functions with tests, and `/style`
9. **Page.** Best flights, earlier finds, graph, history
10. **Link** in the Telegram message, live test, docs

## What you need to do

- Create a free Cloudflare account and run `npx wrangler login`
- Enter the SerpApi key, bot token and invite code as Cloudflare secrets
- Send the invite link to people

## Done when

- A price message shows euros and shekels, and still arrives when the rate service is down
- A second person joins by link, sets a trip and gets their own result
- Someone without the code can't join
- The honeymoon monitor behaves as before, apart from the Phase 0 changes
- Phase 2: each person's link opens only their own flights, and every ranked flight shows its reason
- All tests pass

## Risks

- **Unverified API details:** one real response must confirm that the first price covers the round trip, that landing time and flight number are included, and whether `price_insights` gives ready-made price history
- **Free CPU limit:** Cloudflare allows 10 ms of processing per run. One search at a time should fit, but it must be measured with a real response in task 5. If it doesn't fit, searches move to GitHub Actions, with no trip details printed, since those logs are public
- **Chat ID lookup:** once the bot is connected, the `getUpdates` method in the README stops working. `/status` will show the chat ID instead

## Not included

Several destinations or date ranges per person, Telegram buttons, payment or booking inside the system, open sign-up, a second price source, and moving the honeymoon monitor to the bot.
