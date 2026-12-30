# Personal Flight Bot: Full Specification

Status: Phase 0 built. Phases 1 and 2 specified, not started. Progress and time: [progress.md](progress.md)

## 1. What we're building

A personal flight-watching system for the owner and up to 8 invited people. Each person:

1. Joins through an invite link in Telegram
2. Sets their own trip by message
3. Gets a short Telegram update twice a week, in euros and shekels
4. Opens a private page with their best flights and price history

It is not a public product: no open sign-up, no payments, no booking inside the system.

| Phase | Delivers |
| --- | --- |
| 0 | Shekel prices, friendlier messages, return flight that fits the price. **Built** |
| 1 | Telegram bot: invites, personal search, search budget, saved results |
| 2 | Flight page and smart ranking |
| Later | See "How it grows" |

## 2. Checked against real data (2026-12-29)

One real search, TLV to BKK, Sep 23 to Oct 15 2027, 2 adults, up to one stop:

| Question | Answer |
| --- | --- |
| Search allowance | 250 a month. 239 left on the day |
| Does the first price cover the round trip? | Yes. Offers are marked "Round trip", and the cheapest return came to the same total |
| Landing time and flight number? | Included for every offer |
| Link to Google Flights? | Included in the response |
| Typical price range? | Included: €1,700 to €2,600, with a low/typical/high level |
| Ready-made price history? | Not in this response, so we collect our own |
| Fits Cloudflare's 10 ms limit? | Very likely. The response was 31 KB and took about 0.1 ms to read on a PC. Confirm after deployment |

The cheapest offer was €1,768 for two. The honeymoon target was raised from €1,100 to €1,700, the bottom of the typical range.

## 3. Bot commands

| Command | Does | Allowed values |
| --- | --- | --- |
| `/start <code>` | Join, from the invite link | Valid code, fewer than 8 people |
| `/from TLV` | Origin. Default TLV | 3-letter airport code |
| `/to BKK` | Destination | 3-letter code, different from origin |
| `/dates 2027-09-23 2027-10-15` | Departure and return | Real dates, from tomorrow, return after departure, within 330 days |
| `/people 2` | Passengers. Default 1 | 1 to 9 |
| `/price 1700` | Target for the whole group, in euros. Optional | Whole number above 0 |
| `/stops 1` | Maximum stops. Default 0 | 0, 1 or 2 |
| `/duration 18` | Longest outbound flight. `off` removes it | 1 to 60 hours |
| `/search` | Search now | Once a day |
| `/status` | Settings, next search, chat ID | |
| `/stop` | Leave and delete all data | Asks to confirm with `/stop yes` |
| `/help` | List the commands | |
| `/newlink` | Replace the page link (Phase 2) | |
| `/style balanced` | Ranking preference (Phase 2) | `cheap`, `balanced`, `comfort` |

Rules:

- One watch per person: one route, one pair of dates
- Searching starts once destination and dates are set
- Invalid input changes nothing. The reply shows a correct example
- A group chat counts as one person, and anyone in it can change the search
- People who haven't joined get one reply: the bot is by invitation

## 4. Messages

In Hebrew, short and friendly. No match is not an error, so it never sounds like one.

| Situation | Message |
| --- | --- |
| At or below target | ✈️ Good flight found, with details |
| Above target, or no target set | 📊 Cheapest right now, with details and the typical price range |
| Flights exist, none match | 🔎 No exact match yet, we keep looking |
| Nothing published for the dates | 🔎 Not on sale yet, we keep checking |
| Search failed twice | ⏳ Couldn't check prices this time, we'll try again |
| `/search` has no result after 5 minutes | ⏳ This is taking longer than usual, the result will arrive here. Sent once per search |
| Monthly budget reached | ⏳ Searches are paused until the monthly allowance renews |
| Departure date reached | 🧳 The trip date is here, searching has stopped |

If the exchange rate is unavailable, prices appear in euros only.

Flights with a stop show the waiting time and airport of each stop, outbound and return.

## 5. Architecture

```
Telegram message ──> Cloudflare Worker ──> D1 database
Every minute ──────> Worker takes one person who is due
                       └─> SerpApi ──> filter, save ──> Telegram
Page link ─────────> Worker reads D1 ──> flight page (Phase 2)
```

- One Worker and one D1 database, on Cloudflare's free plan
- Automatic searches run on Sundays and Wednesdays from 07:00 UTC, after the honeymoon monitor
- `/search` is confirmed right away and marks the person as due. Results usually arrive within a few minutes, and the every-minute job tells the person if one is late
- The next search time is saved before searching, so a crash can't repeat and burn searches
- Filtering, messages and SerpApi code are shared with the existing agent, not copied
- The honeymoon monitor stays on GitHub Actions until the bot has passed its live test, then moves to the Worker (step 1.8). GitHub can leave a run waiting for a server, and nothing on our side can fix that

### Code map

| Part | Runs on | Files | Step |
| --- | --- | --- | --- |
| Shared: search, filters, messages, exchange rate | Both | `src/core/`, `src/services/`, `src/messages/` | ✅ |
| Honeymoon monitor | GitHub Actions | `src/monitor/`, `.github/workflows/` | ✅, moves to Cloudflare in 1.8 |
| Commands: read a message, check its values | Cloudflare | `src/bot/commands.ts` | ✅ Written, live from 1.5 |
| Bot: webhook, security checks, schedule, database | Cloudflare | `src/worker/`, `migrations/`, `wrangler.jsonc` | ✅ Written, live from 1.5 |
| Ranking | Cloudflare | `src/core/ranking.ts` | 2.1 |
| Page middleware | Cloudflare | `src/worker/` | 2.2 |
| Page components | Built on Cloudflare, shown in the browser | `src/page/` | 2.3 |

- Outside services: SerpApi, Frankfurter, Telegram
- Each folder has one job, and tests sit next to the file they cover. New folders are created only in the step that needs them
- Page components: flight card, earlier find card, price graph, search history, Google Flights button, and an empty state for no results yet
- The page's look is chosen at the start of step 2.3, from a mock-up the owner approves before any page code is written

### Data

| Table | Holds |
| --- | --- |
| `watches` | Chat ID, trip settings, paused or not, next search time, last manual search, failures in a row. The page link token is added in Phase 2 |
| `searches` | Watch, time, route and dates searched, source, outcome, typical range, exchange rate, Google Flights link |
| `offers` | Search, price, airline, flight numbers, departure, landing, duration, stops, layover airports and waiting times, return details for the top offer |
| `updates` | Telegram update IDs already handled. Cleared after two days |
| `senders` | Chat ID, message count, wrong invite codes. Cleared after two quiet days, or on `/stop yes` |

- `searches` keeps the route, dates and passengers, so changing a trip doesn't mix two price histories
- `outcome` separates found, no match, not on sale and failed
- `source` is saved from day one, ready for a second price source

## 6. Search budget

| Use | Searches a month |
| --- | --- |
| Honeymoon monitor, once a week | ~52, up to 60 |
| 8 people × 2 a week × 2 calls | ~139, up to 144 |
| Left for `/search` | ~59, at least 46 |

- Until the bot goes live, the honeymoon monitor runs every other day (~186 a month). It returns to once a week at deployment (step 1.5)
- The remaining allowance is checked before every bot search. This check is free
- Bot searches pause when 60 or fewer remain, which protects the honeymoon monitor
- Every person added costs about 17 searches a month

## 7. When things go wrong

| Problem | What happens |
| --- | --- |
| SerpApi fails | One retry an hour later, then wait for the next scheduled search. Someone waiting for `/search` is told right away |
| A search is lost in a crash | After 5 minutes it goes back in line, once |
| Person blocked the bot | Their watch pauses, so no searches are wasted. Any message from them resumes it |
| Telegram sends the same message twice | Handled once, using the update ID |
| Same watch fails three times in a row | The owner gets a message |
| Error in one person's search | Others are not affected |

## 8. Security

Built in layers, each shipped with the phase it protects. Nothing goes live before its layer is in place.

### Layer 1: Project and GitHub (before the bot)

- No keys, codes, chat IDs or personal trips in the repo or in public logs. Today a failed send prints the chat ID to the Actions log, which is public. This gets fixed here
- Workflows get read-only access to the repo, and install the exact locked package versions
- Outside GitHub Actions are pinned to an exact version
- Known package vulnerabilities are checked and fixed
- GitHub secret scanning and push protection are on
- Two-step login on GitHub, Cloudflare, SerpApi and Telegram where offered

### Layer 2: Bot (ships with Phase 1)

Every Telegram request passes these checks in order, before any command runs:

1. Correct method, path and size
2. Telegram's webhook secret matches
3. Update not already handled
4. Sender has joined, or is joining with a valid code
5. Sender is within the message limit: 20 a minute
6. Command values are valid

Also:

- Every database query is limited to the sender's own chat ID, and values are never pasted into query text
- Wrong invite codes: 5 tries, then a one-hour block. The code can be replaced at any time
- Keys live only in Cloudflare secrets
- Text from users and airlines is escaped in messages
- Errors shown to people contain no technical details. Logs contain no keys, and an internal watch number instead of a chat ID
- `/stop yes` deletes settings, searches, offers and the page

### Layer 3: Page middleware (ships with Phase 2)

One middleware in front of every page request, so no page can skip it:

| Check | Does |
| --- | --- |
| Method and path | Only page views are allowed. Everything else is refused |
| Request limit | Per visitor, to stop link guessing and flooding |
| Link token | At least 128 random bits. A wrong or deleted link gets the same "not found" |
| Data scope | The page receives only the watch that belongs to the token |
| Security headers | HTTPS only, no outside scripts, no embedding in other sites, no link leaking to other sites |
| Privacy | Not stored by shared caches, not indexed by search engines |

- `/newlink` replaces a page link that was shared by mistake
- The page is view only. Changes are made in Telegram

### Layer 4: Future (only if the page allows changes or more people join)

- Sign-in through Telegram, verified on the server, with expiring sessions
- Protection against forged requests on every change
- Separate owner and member permissions
- A log of sensitive actions: joining, leaving, changing a link
- A full security review before opening the system beyond invited people

### If a key leaks

1. Replace the key at its source: BotFather, SerpApi or Cloudflare
2. Update it in GitHub and Cloudflare secrets
3. Check SerpApi usage and recent bot activity
4. For the bot, also replace the webhook secret and invite code

## 9. Flight page and ranking (Phase 2)

The page shows, in Hebrew and sized for a phone:

- Up to three best flights from the latest search, each with a reason: "€100 more, but 6 hours shorter"
- Up to three good finds from earlier searches, marked with the date found, since they may be gone
- A price graph, with the typical price range behind it
- Search history
- A button to Google Flights

**Access:** a long random link per watch, view only, no login. Anyone with the link can open it, so it shows no name or chat ID, and search engines are asked not to index it.

**Ranking:** a plain formula, no AI. Lowest wins:

```
true cost = price
          + people × outbound hours × hour value
          + people × trip days lost × day value
```

| `/style` | Hour value | Day value |
| --- | --- | --- |
| `cheap` | €5 | €20 |
| `balanced` (default) | €10 | €40 |
| `comfort` | €20 | €80 |

- Days lost: nights between departure and landing dates, plus one if landing after 16:00 local time
- The values are starting guesses, to be tuned on real results
- Ranking uses the outbound flight only. Return details are fetched for the top flight, which keeps a search at 2 calls. All three would take 4
- The same flight never appears twice in a list
- A flight with missing details is still shown, after the complete ones

## 10. Testing

**Automatic, no network, on every change:**

| Area | Covers |
| --- | --- |
| Commands | Every command, valid and invalid values, date edge cases |
| Search code | Fixtures cut from the real response, missing fields, errors |
| Budget | 61, 60 and 0 searches left, `/search` twice in a day |
| Database | Two people never see or change each other's data, `/stop yes` leaves nothing behind |
| Webhook | Wrong secret, repeated update, unknown sender, ninth person, message limit, repeated wrong codes |
| Messages | One test per row in section 4 |
| Ranking | Each style, ties, missing data, landing just before and after 16:00 |
| Page | No results yet, escaped text |
| Page middleware | Wrong, deleted and replaced links, refused methods, request limit, every security header |
| Logs | No keys or chat IDs in any output |

**Live, before Phase 1 is done:**

1. The owner joins, sets a trip and gets a real price
2. A second person joins by link and gets a different result
3. Someone without the code is refused
4. The Cloudflare dashboard shows no processing-limit errors
5. An automatic search arrives without anyone asking
6. The honeymoon monitor still sends its messages, before and after its move to the Worker

**Live, before Phase 2 is done:** the link opens on a phone, shows only that person's flights, and the prices match the Telegram message.

## 11. Tasks

**Phase 1:** (1) project security, layer 1, (2) search code takes settings as arguments, (3) commands, (4) database and Worker with security layer 2, (5) deploy, (6) live test, (7) docs, (8) honeymoon monitor moves to the Worker, which needs several date windows per person, and its GitHub schedule is removed, (9) flexible trip length

**Phase 2:** (8) ranking and `/style`, (9) security middleware, layer 3, (10) page, (11) link in messages, live test and docs

**Needed from the owner:** `npx wrangler login`, entering the secrets, and inviting a second person for the test.

### Step 1.9: Flexible trip length

The person gives a range, such as 18 to 24 days, and the bot finds which length is cheapest.

- Checking every length each time would cost one more search per length, which the free allowance can't cover
- Instead, each scheduled search tries a different length. The bot remembers the prices and recommends the cheapest length, with the date it was checked
- No extra searches, but it takes a few weeks to cover the whole range, and prices move meanwhile
- Comes after 1.8, because it builds on several date windows per person
- Open: the range for the honeymoon

## 12. How it grows

Each step has a trigger, so nothing is built before it's needed:

| Step | When | Needs |
| --- | --- | --- |
| Alert only when the price drops | People say there are too many messages | A few weeks of history |
| Sharing results between people | Two people search for the same flight | Matching on route, dates, passengers and filters |
| More than 8 people | Someone is waiting to join | A paid SerpApi plan, or one search a week |
| Changing the trip from the page | People find commands inconvenient | Security layer 4, starting with Telegram sign-in |
| A second price source | Google Flights misses prices people find elsewhere | Research: access, cost, baggage differences |

## 13. Known limits

- The exchange rate is a reference rate, updated on working days. Cards and airlines charge slightly differently
- Prices can change between the message and the booking
- Baggage isn't compared
- After the bot is connected, the README's `getUpdates` method stops working. `/status` shows the chat ID instead
