# Webring

Minimalist self-hosted webring with an open API, embeddable widget, background health checker (automatically skips unreachable sites while preserving their slot), Telegram authentication, member dashboard, and admin panel.

## Stack

- **Runtime & Backend:** Bun + Hono
- **Database:** SQLite (`bun:sqlite`) + Drizzle ORM
- **Frontend:** React + Vite + Tailwind CSS
- **Shared:** TypeScript + Zod

## Quick Start

```bash
# 1. Install dependencies
bun install

# 2. (Optional) Seed demo data
bun run seed

# 3. Run API (port 3001) and frontend (port 5173)
bun run dev
```

- Frontend: `http://localhost:5173`
- Public API: `http://localhost:3001/api/v1/ring`
- Embed Widget: `http://localhost:3001/widget.js`

## Telegram Auth Configuration

Copy `.env.example` to `.env` and set:
- `TELEGRAM_BOT_TOKEN` — bot token from `@BotFather`
- `TELEGRAM_BOT_USERNAME` — bot username (without `@`)
- `ADMIN_TELEGRAM_IDS` — comma-separated admin Telegram user IDs
- `DEV_AUTH_ENABLED=false` — disable local dev login in production

## Scripts

- `bun run dev` — run API and web app in dev mode
- `bun run test` — run unit & end-to-end API tests
- `bun run typecheck` — typecheck all workspace packages
- `bun run build` — production frontend build
