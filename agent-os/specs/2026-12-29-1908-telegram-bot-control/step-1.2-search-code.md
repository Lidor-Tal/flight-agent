# Step 1.2: Search code takes settings as arguments

Part of [spec.md](spec.md). Status: built and checked on 2026-12-30.

## Why

The code that talks to SerpApi sits in `src/index.ts` and reads its settings from environment variables, once, when the program starts. That works for one trip per run. The bot handles several people in one program, each with a different trip, so the same code must accept the trip as an argument.

## What changes

A new file, `src/serpApi.ts`, holds the three functions that move out of `src/index.ts`:

| Function | Today | After |
| --- | --- | --- |
| Build the search address | Reads environment variables | Takes the key and the trip settings |
| `searchFlights` | Takes a destination | Takes the key and the trip settings |
| `fetchReturnInfo` | Takes a destination and token | Takes the key, the trip settings and token |

```ts
export interface SearchSettings {
  origin: string;
  destination: string;
  departDate: string; // "2027-09-23"
  returnDate: string;
  adults: number;
  departFromHour: number;
  departToHour: number;
  returnFromHour: number;
  returnToHour: number;
  maxStops?: number; // 0 = nonstop. Not set = any number of stops
}
```

- `src/serpApi.ts` never reads environment variables and uses nothing specific to Node, so it runs on GitHub Actions and on Cloudflare
- `src/index.ts` still reads the environment variables, turns them into `SearchSettings`, and runs the same flow as today
- `NONSTOP_ONLY` stays supported. `src/index.ts` translates it to `maxStops: 0`

## What stays the same

- The honeymoon monitor: same searches, same number of calls, same messages
- Workflow settings and `.env` names
- Filtering, messages, exchange rate and Telegram code, which already take arguments

## Not in this step

Landing time, flight numbers, typical price range and the Google Flights link are needed only when the bot saves results. They are added in step 1.4.

## Tests

No network. Fixtures are cut from the real response saved on 2026-12-29, without the key.

| Case | Expected |
| --- | --- |
| Honeymoon settings | The search address has the right route, dates, passengers, hours and stops |
| `maxStops` 0, 1 and not set | `stops` is 1, 2 and absent |
| Two trips, one after the other | Neither affects the other |
| Real response | Price, time, airline, stops and duration are read correctly |
| Only one of the two result lists present, or none | Works, or returns an empty list |
| SerpApi error | `searchFlights` fails with the destination and status |
| Several return flights | The cheapest is used |
| Return search fails or is empty | No return details, and the run continues |

## Done when

1. The existing 17 tests and the new ones pass, and the type check is clean
2. For the honeymoon settings and for the default settings, the search addresses are identical before and after the change
3. A full run against a fake network sends the same messages before and after
4. The owner has seen the changes and approved the push

No real searches are used.
