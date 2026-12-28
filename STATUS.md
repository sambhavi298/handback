# Status and next steps

Written on 28 December 2026. Tick things off as you go.

## Where things stand

Version 1 is built, tested and on GitHub. **It is not online yet**, because that needs accounts only Sambhavi can create.

| Part | State |
| --- | --- |
| Accounts, roles, posting, search, claims, desk, admin | Built and tested |
| Skeletons, empty states, save with undo, page transition, phone to laptop layouts | Built and tested in Chrome |
| Tests on every push | Working on GitHub |
| Deploy with automatic rollback | Written, tested only against a pretend Render |
| Nightly backup and weekly test restore | Scripts tested on a laptop, never run on GitHub |
| Traces, p95 dashboard and alerts | The server sends the right data. The dashboard and alerts have never been opened in Grafana |
| Photos on R2, email through Resend | Written, never tried with the real services |

The measured numbers are in SPEC.md under "What was measured". They come from a laptop, so do not use them as live-site numbers on a resume.

## Start it again on your computer

1. Open Docker Desktop and wait until it is running.
2. In this folder, run `npm run services`.
3. Run `npm run dev:server` in one terminal and `npm run dev:client` in another.
4. Open http://localhost:5173 and log in as `admin@`, `desk@`, `finder@` or `owner@example.com`. The password is `handback-demo`.

To stop: press Ctrl+C in both terminals, then run `docker compose stop`. The data is kept.

## Next steps, in order

### 1. Try it and note what to change
- [ ] Post an item, claim it from another account, approve it at the desk and mark it returned.
- [ ] Open it on a narrow window and note anything about the look or wording you want different.
- [ ] Read "Choices made while building" in SPEC.md and change what you do not agree with.

### 2. Understand the code, for interviews
Go through one part at a time, and explain each back in your own words:
- [ ] How a claim works: `server/src/routes/desk.ts` and `server/prisma/migrations`
- [ ] Log in and sessions: `server/src/routes/auth.ts`, `server/src/lib/sessions.ts`
- [ ] Who can do what: `server/src/lib/permissions.ts`, `server/test/roles.test.ts`
- [ ] Photos: `server/src/lib/photos.ts`
- [ ] Search, paging and the N+1 fix: `server/src/routes/items.ts`, `server/src/lib/items.ts`
- [ ] Cache and rate limits: `server/src/lib/cache.ts`, `server/src/lib/rate-limit.ts`
- [ ] The website: `client/src/hooks.ts`, then `client/src/pages`
- [ ] Rollback and backups: `scripts/deploy.mjs`, `scripts/backup.sh`

### 3. Put it online
README.md, under "Put it online", has the details of each step.
- [ ] Neon, Upstash, Cloudflare R2, Resend and Grafana Cloud accounts
- [ ] The Render service, from `render.yaml`
- [ ] Secrets and variables in the GitHub settings
- [ ] Keep `BACKUP_PASSPHRASE` somewhere safe. Without it no backup can be opened.
- [ ] Protect the `main` branch
- [ ] Sign up on the live site and make yourself admin

### 4. Check the live site
- [ ] The full journey works, including photos and emails
- [ ] `TRUST_PROXY` is right: rate limits must see each visitor's own address
- [ ] Run the "Backups" workflow by hand once, and see both jobs pass
- [ ] Deploy a broken version on purpose, and time the rollback
- [ ] Open the Grafana dashboard and see real requests in it
- [ ] Try it on a real Android phone and iPhone, and in Safari and Firefox
- [ ] Measure p95 on the live site and fill in the resume lines in SPEC.md

### 5. Real users
- [ ] Open it to one hostel, class or club

## Decisions waiting for Sambhavi

| Question | Why it matters |
| --- | --- |
| Stay on Render's free plan? | With a similar processor limit, logging in took 1 to 3 s, posting a photo 4 to 5 s and starting up 78 s. A paid plan would be faster. |
| Add idempotency keys? | If a photo post times out it may still have been saved, so trying again could post it twice. This is on the "ask first" list. |
| Buy or claim a domain? | Resend needs one before it can email other people, so password resets do not work for others without it. |
| Check that email addresses are real at sign up? | Today anyone can sign up with an address that is not theirs. |
