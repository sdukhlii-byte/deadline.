# DEADLINE. — Narrative RPG prototype

**Status:** runnable local prototype, not a production release. One free 16-chapter cyberpunk story with 53 scene nodes, 3 endings, three languages (EN/ES/RU), deterministic character memory and gated choices. Five other worlds are placeholders. Story duration has not been measured. No finished paid stories, subscription, wallet, push scheduler, video exports, or affiliate engine yet.

## Run locally
Requires Node.js 22+. No dependencies needed for local demo.

```sh
npm test
npm run dev
```

Open http://localhost:3000. Demo progress lives in server memory and disappears after restart. Never enable DEMO_MODE on a public deployment.

## Story editing
Edit `content/neonzero.{en,es,ru}.txt` and `content/build.mjs`, then `node content/build.mjs`. Each row contains seven pipe-delimited fields. Story IDs, chapter IDs, clue IDs and conditions are language-independent. The current build skips incomplete source sets. `rpg.js` implements traits, NPC trust/fear, memory flags, danger, deduction and conditions. The authored examples include Mara remembering an early call and Inez offering a choice based on the courier encounter.

## Railway / Telegram preparation (not live-tested)
1. Create a private GitHub repository and upload this directory. Create Railway project with app service from the repo and a PostgreSQL service. Use the Dockerfile; expose the app via a public HTTPS domain.
2. Create bot with BotFather. Configure Mini App / menu button URL to that domain. Set Railway environment variables based on `.env.example`, including `DATABASE_URL` referencing PostgreSQL. `DEMO_MODE=false`. Do not commit credentials.
3. Set webhook using Telegram Bot API `setWebhook` to `https://YOUR_DOMAIN/telegram/webhook` with `secret_token` equal to `WEBHOOK_SECRET` and allowed updates `message`, `pre_checkout_query`. Use secure shell variables rather than publishing your token.
4. Check `/healthz`; launch from Telegram. Test initData authentication, real PostgreSQL transactions, successful_payment and refund handling in Telegram's test environment before accepting money. Current published case is free; existing single-case invoice backend is scaffolding only, not a validated commercial flow. UI strings and bot commands need more complete localization. Production requires privacy/terms, support, backups, observability and security review.

Official docs: https://core.telegram.org/bots/webapps ; https://core.telegram.org/bots/payments-stars ; https://docs.railway.com/databases/postgresql
