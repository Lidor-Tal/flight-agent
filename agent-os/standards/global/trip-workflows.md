# Trip Workflows

One workflow file per trip: `.github/workflows/check-flights-<trip>.yml`

```yaml
env:
  SERPAPI_KEY: ${{ secrets.SERPAPI_KEY }} # credentials: Secrets
  DESTINATIONS: "LCA,RHO,HER"             # trip settings: inline
  ADULTS: "4"
  MAX_PRICE_EUR: "1400"                   # total for the group
```

- New trip = new file. Don't edit another trip's workflow
- Only `SERPAPI_KEY`, `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` go in Secrets
- Set the cron per trip; include `workflow_dispatch` for manual runs
- Read-only `permissions`, Actions pinned to a commit hash, `npm ci`. Logs are public: never print chat IDs
- Delete the file once the trip's dates pass; its cron keeps using SerpApi quota

Why: isolation, independent schedules, all of a trip's settings in one place.
