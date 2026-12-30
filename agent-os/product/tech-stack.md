# Tech Stack

## Frontend

N/A. Output is Telegram messages. A frontend may be added later if the project grows.

## Backend

- TypeScript on Node 24 (ES modules)
- `tsx` to run TypeScript directly, with no build step
- `dotenv` for local configuration

## Database

N/A. Nothing is stored between runs.

## Other

- **Flight data:** SerpApi (Google Flights engine)
- **Delivery:** Telegram Bot API
- **Scheduling and hosting:** GitHub Actions cron, with credentials in GitHub Secrets
- **Testing:** Vitest
