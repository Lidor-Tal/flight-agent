# Product Roadmap

## Phase 1: MVP

Built:

- Outbound and return search through SerpApi
- Multiple destinations and multiple Telegram recipients
- Filtering by departure hours, stops and outbound duration
- Cheapest flight and run average, compared to a target price
- Heartbeat and error alerts
- Scheduled runs on GitHub Actions
- Honeymoon monitor (TLV to BKK, six date windows) on `main`
- Expired trip monitors removed, leaving about 52 of SerpApi's 100 free searches a month in use
- README covering setup for others, including `MAX_STOPS` and `MAX_DURATION_HOURS`

Remaining:

- Confirm the honeymoon monitor with a live run that delivers prices to Telegram
- Add `MAX_STOPS` and `MAX_DURATION_HOURS` to `.env.example`

## Phase 2: Post-Launch

- One summary message comparing all date windows, instead of one message per window
- Booking link in the message
- Price history across runs, showing whether prices are rising or falling (needs storage)
- Monitor setup through Telegram commands (needs something listening for messages, which affects the "no server" approach)

## Later, if the project grows

- A frontend that shows the messages or the price differences
