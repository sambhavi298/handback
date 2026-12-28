# Handback

A lost-and-found website for a campus. You post what you found, the owner claims it by describing a detail the photo does not show, and desk staff hand it back.

[SPEC.md](SPEC.md) has the full plan, the choices made, and how each requirement is proved.

## Run it on your computer

You need Node 24 and Docker.

```sh
npm install
npm run services                    # starts Postgres and Redis
npm run migrate -w server           # makes the tables
npm run seed:demo -w server         # adds made-up items and four accounts
npm run dev:server                  # in one terminal
npm run dev:client                  # in another, then open http://localhost:5173
```

The demo accounts are `admin@`, `desk@`, `finder@` and `owner@example.com`. The password is `handback-demo`.

## Check it

| Command | What it does |
| --- | --- |
| `npm test` | API tests against real Postgres and Redis |
| `npm run build && npm run test:browser` | Browser tests in Chrome |
| `npm run test:deploy` | Tests the rollback against a pretend host |
| `npm run typecheck` | Checks the types |
| `npm run check:secrets` | Looks for leaked keys |
| `npm run measure:speed -w server` | N+1 and cache numbers |
| `npm run load` | k6 load test against a server on port 3000 |

## Where things are

| Folder | What is in it |
| --- | --- |
| `client/src/pages` | One file per screen |
| `client/src/components` | Shared pieces: cards, buttons, layout, messages |
| `client/src/hooks.ts` | Data loading, the search delay, and saving with undo |
| `client/src/styles.css` | Colours, fonts and the page transition |
| `server/src/routes` | The API, one file per area |
| `server/src/lib` | Sessions, permissions, rate limits, cache, photos, email, storage |
| `server/src/jobs` | The hourly clean-up: 7-day pickups and 60-day archiving |
| `server/prisma` | The tables, and the rules Postgres enforces |
| `e2e` | Browser tests |
| `scripts` | Deploy with rollback, backup, test restore, secret check |
| `ops/grafana` | The p95 dashboard and alerts |
| `.github/workflows` | What GitHub runs on every push, every night and every week |

## Put it online

The code is ready, but these accounts have to be made by you. All have free plans.

1. **Neon** (Postgres 18, Singapore): copy the pooled address and the direct address.
2. **Upstash** (Redis, Singapore): copy the `rediss://` address.
3. **Cloudflare R2**: make two private buckets, one for photos and one for backups. Make one key that can use only the photo bucket, and a second key that can use both, for the backups.
4. **Resend**: make a key. Sending to other people needs a domain you own.
5. **Grafana Cloud**: copy the OTLP address and header. Import `ops/grafana/dashboard.json` and `ops/grafana/alerts.yaml`.
6. **Render**: New > Blueprint, pick this repository, and fill in the values it asks for. `.env.example` explains each one.
7. **GitHub**, in Settings > Secrets and variables > Actions:

| Kind | Name | Value |
| --- | --- | --- |
| Secret | `RENDER_API_KEY` | From your Render account settings |
| Secret | `R2_ENDPOINT` | The same one Render has |
| Secret | `BACKUP_R2_ACCESS_KEY_ID`, `BACKUP_R2_SECRET_ACCESS_KEY` | The second R2 key |
| Secret | `BACKUP_DATABASE_URL` | Neon's direct address |
| Secret | `BACKUP_PASSPHRASE` | A long random text. **Keep a copy somewhere safe: without it no backup can be opened.** |
| Variable | `RENDER_SERVICE_ID` | Starts with `srv-`. Deploys are skipped until this is set. |
| Variable | `SITE_URL` | For example `https://handback.onrender.com` |
| Variable | `R2_BUCKET`, `BACKUP_BUCKET` | The bucket names. Backups are skipped until `BACKUP_BUCKET` is set. |

8. In Settings > Branches, protect `main` and require the checks `checks`, `server-tests`, `browser-tests` and `image`.
9. Sign up on the live site, then make yourself an admin from your computer:
   `DATABASE_URL="<Neon address>" npm run make-admin -w server -- you@example.com`

After the first deploy, check that rate limits see each visitor's own address: `TRUST_PROXY` must equal the number of proxies in front of the server.
