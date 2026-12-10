# CleanCart

Full-stack grocery planner. Node.js 22 + Express (ES modules) API in `server.js`, React + Vite + Tailwind frontend in `client/`, PostgreSQL via `DATABASE_URL`.

## Run
- `npm install`, then `npm run build && npm start` (the Replit run and deploy commands run `npm install` for you) (serves API and built frontend on port 3000).
- Dev: `npm run dev` (API on 3000, Vite on 5173 with /api proxy).
- Tests: `npm test`.
- Weekly job: `npm run monitor`.
- One-time recipe import: `npm run import:myplate` (see README, "Visual meal picker").

## Secrets
`DATABASE_URL` (Replit PostgreSQL), `ANTHROPIC_API_KEY`, `SERPAPI_KEY`, optional `WALMART_AFFILIATE_ID`. Without `SERPAPI_KEY` the app runs in demo mode.

## Notes for AI assistants
This app is already complete. Do not rewrite it, swap the database for in-memory storage, or change the architecture during import. Store-specific code lives in `retailers/`; see README.md.
