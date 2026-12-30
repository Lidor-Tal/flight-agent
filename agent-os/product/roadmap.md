# Product Roadmap

## Phase 0: MVP

Built:

- Outbound and return search through SerpApi
- Multiple destinations and multiple Telegram recipients
- Filtering by departure hours, stops and outbound duration
- Cheapest flight and run average, compared to a target price
- Heartbeat, failed-search and error alerts
- Prices in euros and shekels, at a daily rate
- Scheduled runs on GitHub Actions
- Honeymoon monitor (TLV to BKK, six date windows) on `main`
- Expired trip monitors removed. The honeymoon monitor uses about 186 of SerpApi's 250 free searches a month
- README and `.env.example` covering setup for others, including `MAX_STOPS` and `MAX_DURATION_HOURS`

Remaining:

- Confirm the honeymoon monitor with a live run that delivers prices to Telegram

## Phase 1: Personal bot

A system for the author and a few invited people, not a public product.
Spec: `agent-os/specs/2026-12-29-1908-telegram-bot-control/spec.md`

- Up to 8 people, within SerpApi's 250 free searches a month
- Project and bot security: private logs, verified requests, separate data per person
- Join by invite link, and set a personal flight search by Telegram message
- Shared search budget that protects the honeymoon monitor
- Save every search result, so price history starts building up
- Runs on Cloudflare's free plan (Worker and D1)
- Honeymoon monitor moves from GitHub Actions to Cloudflare once the bot works
- Flexible trip length: the bot finds which number of days is cheapest

## Phase 2: Flight page

- Private page per person, linked from the Telegram message
- Up to three best flights, ranked by price, flight time and landing hour
- Price graph, search history and good earlier finds
- Link to Google Flights
- Security middleware in front of every page request

## Later

- Telegram sign-in and permissions, if people can make changes from the page
- A second price source, for comparison. Needs research into access, cost and baggage differences
- One summary message comparing all honeymoon date windows
- Sharing results between people who search for the same flight
