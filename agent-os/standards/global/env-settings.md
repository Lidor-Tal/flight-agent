# Env Settings

New env settings are optional. Unset or empty = existing monitors behave exactly as before.

```ts
maxStops: MAX_STOPS ? parseInt(MAX_STOPS) : undefined, // "" counts as unset

// in filterDeals: enforce only when set, and let missing data through
criteria.maxStops === undefined ||
  d.stops === undefined ||
  d.stops <= criteria.maxStops
```

- Never drop a flight silently because a field is missing
- Replacing a setting: keep the old one working (`DESTINATIONS` falls back to `DESTINATION`; `MAX_STOPS` overrides `NONSTOP_ONLY`)
- Changing what an existing setting means affects every monitor: do it only as an explicit decision, after checking each workflow
- Add every new setting to the README table and `.env.example`
