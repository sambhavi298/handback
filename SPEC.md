# Handback: full-stack project spec

Version 1 is built. This file describes what the code does today, and Sambhavi can change any choice in it. The choices made while building are listed under "Choices made while building".

## The idea

Handback is a lost-and-found website for a campus. Someone who finds an item posts a photo of it. The person who lost it searches, claims it, and proves it is theirs. Desk staff check the proof and hand it back.

One idea makes it work: when posting, the finder also records a **hidden detail** that the photo does not show, such as a sticker inside the case. Only the real owner can describe it, so staff can tell a true claim from a false one.

It is easy to explain because there is one thing (a found item) and one action (a claim). It is also a natural home for every requirement: photos need WebP and lazy loading, search needs a debounce, and approving claims needs roles.

Left out of version 1 to keep it simple: “I lost this” posts, chat, maps, payments and AI matching.

## Who can do what

There are three account roles, plus visitors who are not logged in. Each role can do everything the one before it can.

| Action | Visitor | Member | Desk staff | Admin |
| --- | --- | --- | --- | --- |
| Browse and search items | Yes | Yes | Yes | Yes |
| Post a found item, edit own open posts | No | Yes | Yes | Yes |
| Save an item, claim an item | No | Yes | Yes | Yes |
| See the hidden detail | No | Own posts only | Yes | Yes |
| Approve or reject claims, mark as returned | No | No | Yes | Yes |
| Remove any post | No | No | Yes | Yes |
| Change roles, suspend accounts | No | No | No | Yes |
| Edit categories and places, read the audit log | No | No | No | Yes |

Nobody can decide a claim they made themselves, whatever their role.

## How a claim works

The whole product is this one flow.

1. The finder posts the item.
2. The owner claims it with proof.
3. Desk staff compare the proof with the hidden detail.
4. If it matches, the item is ready for pickup and the owner has 7 days. Desk staff hand it over and it is marked returned.
5. If it does not match, the claim is rejected. The item stays open and others can still claim it.

Five rules fill in the edges:

- Several people can claim the same item, but only one claim can be approved.
- An approved item that is not collected in 7 days opens again.
- An item nobody claims in 60 days is archived.
- ID cards and bank cards are posted without a photo, so no private number is shown.
- Every approval, rejection, return and role change is written to the audit log.

## Screens

Seven screens cover everything. A visitor sees only the first two and the login page.

| Screen | What is on it | Who sees it |
| --- | --- | --- |
| Browse | Search box, filters for category and place, photo cards, Load more button | Everyone |
| Item page | Photos, where and when it was found, Save button, Claim button | Everyone |
| Sign up, log in, reset password | One short form each | Visitors |
| Post a found item | Up to 3 photos, title, category, place, date, hidden detail | Members |
| My activity | My claims, my posts, my saved items | Members |
| Desk queue | Each waiting claim, with the owner’s proof beside the hidden detail | Desk staff |
| Admin | Accounts and roles, categories, places, audit log | Admins |

## Tech stack and architecture

Version 1 is one Express server that serves both the website and the API. One address means simpler cookies, one thing to deploy and one thing to roll back.

One Express server in one Docker container on Render serves the React app and the API. It uses PostgreSQL on Neon, Redis on Upstash, Cloudflare R2 for photos and backups, Resend for email and Grafana Cloud for monitoring. GitHub Actions tests, deploys, rolls back, backs up nightly and test-restores weekly.

| Part | Choice | Why |
| --- | --- | --- |
| Frontend | React, TypeScript, Vite, Tailwind CSS | Each speed and interface item is built by hand, so it can be explained |
| Pages and data | React Router, TanStack Query | Page transitions, paging, and undoing a failed save |
| Backend | Node.js, Express, TypeScript, Zod | Small, familiar and easy to trace |
| Database | PostgreSQL with Prisma | Rules in the database, parameterised queries by default |
| Cache and limits | Redis | Shared by the cache and the rate limiter |
| Photos | sharp and Cloudflare R2 | sharp makes the WebP files, R2 stores them privately, and the server sends them |
| Email | Resend | Password resets and claim decisions |
| Monitoring | Pino, OpenTelemetry, Grafana Cloud | Logs, traces and p95 in one place |
| Testing | Vitest, Supertest, Playwright, k6 | API, browser and load tests |
| Delivery | Docker, GitHub Actions, Render | Test, deploy, roll back |

The code is one repo using npm workspaces: `server/` for the API now, and `client/` for the website when its first block starts. Node 24 runs the TypeScript files directly, so the server has no build step; `tsc` only checks types.

## Choices made while building

| Choice | What was picked | Why | What it costs |
| --- | --- | --- | --- |
| Look | A cloakroom ticket: pale page, dark green, marigold, a perforated edge on each card | Fits a lost-property desk, and every item needs a number anyway | A light look only, no dark mode |
| Fonts | Bricolage Grotesque for headings, Atkinson Hyperlegible for text | The second was drawn to be easy to read | Two font files to load |
| Ticket number | The item's own id | One number for the site, the desk and the database | People can guess how many items there have been |
| Sending photos | Through the server, from a private bucket | No domain needed, and one address for everything | Uses the server's bandwidth |
| Clean-up | At start-up and every hour, inside the server | The free server sleeps, so a fixed daily time could be missed | A late pickup can run over by up to an hour, or longer while the server sleeps |
| When Redis is down | Limits are counted in the server's memory for a while | The site keeps working and the limits still hold | Counts start again after a restart |
| Reset links | The code sits after a # in the address | Browsers never send that part, so it cannot reach a log | None |
| One claim each | A person whose claim was rejected or expired cannot claim that item again on the site | Stops people guessing until they are right | They have to visit the desk |
| Prisma 7 | Version 7, with two of its inner packages raised to patched versions | Version 8 had no matching client yet | The two pins in `package.json` can go when Prisma updates them |

## Data model

Nine tables hold everything. The important rules live in the database, so a bug in the code cannot break them.

| Table | Main columns | Rule the database enforces |
| --- | --- | --- |
| `users` | name, email, password\_hash, role, is\_suspended | Email is unique |
| `sessions` | token\_hash, user\_id, expires\_at | Only the hash of the token is stored |
| `categories` | name, allows\_photos | Name is unique |
| `places` | name | Name is unique |
| `items` | title, description, category\_id, place\_id, found\_on, hidden\_detail, status, posted\_by, pickup\_by | Status is open, claimed, returned or archived |
| `item_photos` | item\_id, position, storage\_key, width, height | At most 3 per item |
| `claims` | item\_id, claimant\_id, proof, status, decided\_by | One claim per person per item, and one approved claim per item |
| `saves` | user\_id, item\_id | One save per person per item |
| `audit_log` | actor\_id, action, target, created\_at | Rows can be added but not changed or deleted |

Three indexes matter most: items by status with the newest first for the Browse page, a trigram index on title and description so partial words match, and claims by status for the desk queue.

## API

| Method and path | What it does | Lowest role |
| --- | --- | --- |
| `POST /api/auth/signup`, `/login`, `/logout`, `/forgot`, `/reset` | Accounts and sessions | Visitor |
| `GET /api/items?q=&category=&place=&cursor=` | Search and list, 24 at a time | Visitor |
| `GET /api/items/:id` | One item, without the hidden detail | Visitor |
| `POST /api/items` | Post an item with photos | Member |
| `PATCH /api/items/:id` | Edit own open item | Member |
| `PUT` and `DELETE /api/items/:id/save` | Save or unsave | Member |
| `POST /api/items/:id/claims` | Claim an item with proof | Member |
| `GET /api/me` | Who is logged in, and which items they saved | Visitor |
| `GET /api/options` | Categories and places | Visitor |
| `GET /api/me/claims`, `/posts`, `/saves` | My activity | Member |
| `GET /api/desk/claims?view=waiting` or `pickup` | Claims to decide, or ready for pickup, with proof and hidden detail | Desk staff |
| `POST /api/desk/claims/:id/approve`, `/reject` | Decide a claim | Desk staff |
| `POST /api/desk/items/:id/return` | Mark as handed back | Desk staff |
| `DELETE /api/desk/items/:id` | Remove a post | Desk staff |
| `GET` and `PATCH /api/admin/users/:id` | View an account, change its role, suspend it | Admin |
| `GET /api/admin/audit` | Read the audit log | Admin |
| `GET /health/ready` | Tells the host whether the server and database are up | None |

Two smaller admin routes list all accounts (`GET /api/admin/users`) and edit the categories and places. Password-reset links are kept in Redis and expire after 30 minutes.

## Security: 6 requirements

| Requirement | How it works in Handback | How to prove it |
| --- | --- | --- |
| Argon2id password hashing | Starts at the [OWASP minimum](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html): 19 MiB of memory, 2 iterations, parallelism 1. Raised if the live server has room. | The stored value starts with `$argon2id$`. A wrong password and an unknown email give the same message. |
| API keys on the server only | Keys for storage, email, database and cache sit in the host’s settings. The browser only ever calls `/api`. No secret gets a `VITE_` name, because Vite copies those into the browser code. | The test pipeline scans the repo and the built frontend for keys and fails if it finds one. |
| Role-based access control | One list maps each role to its allowed actions, and every protected route checks it. The role is read from the database on each request, so a demoted account loses access at once. | A test calls every route as all four roles and checks who gets in. |
| Parameterised queries | Prisma sends values separately from the SQL. The one handwritten query, the health check, uses the safe `$queryRaw` template, and the secret check bans `$queryRawUnsafe`. | A test searches for `' OR 1=1 --` and gets a normal “no results”. |
| Rate limiting | Counters in Redis, with the limits listed below. | A test goes one over a limit and gets a 429 with a wait time. |
| Secure cookies | One `__Host-session` cookie: HttpOnly, Secure, SameSite=Lax, 7 days. The site and API share one address, so no cross-site cookie is needed. | A test reads the cookie header. Logging out deletes the session. |

The most important security test is a small one: a member’s view of an item must never contain the hidden detail.

### Starting rate limits

| Action | Limit | Counted by |
| --- | --- | --- |
| Failed logins | 5 in 15 minutes | Email plus network address |
| Sign-ups | 30 an hour | Network address |
| Browsing, logged in | 120 a minute | Account |
| Browsing, visitor | 600 a minute | Network address |
| Posting items | 10 a day | Account |
| Claiming items | 5 a day | Account |

Password-reset emails are also limited, to 5 an hour for each email and network address.

Campus Wi-Fi can put hundreds of students behind one network address. Limits by address therefore stay high, and limits by account do the real work.

## Speed: 7 requirements

| Requirement | How it works in Handback | How to prove it |
| --- | --- | --- |
| Redis caching where it helps | Three things are cached: the first Browse page (60 seconds), single items (60 seconds), categories and places (1 hour). A change clears the matching entry. Search results, claims and hidden details are never cached. If Redis is down, the server reads Postgres instead. | Record p95 with the cache on and off. Keep a cached item only if it wins. |
| Debounced search | Waits 300 ms after the last key, starts at 2 letters, and cancels the older request. | A browser test types “water bottle” quickly and sees one request, not one per letter. |
| Lazy-loaded images | Photos below the first row load only when scrolled near. The first row loads at once, because it is already visible. | The network panel shows no request for a photo that is off screen. |
| Photos converted to WebP | The browser shrinks large photos before sending. The server accepts JPEG, PNG or WebP up to 8 MB. It makes a 400 px card photo and a 1200 px full photo, both WebP. This also removes the GPS location that phones hide in photos. | A test uploads a JPEG with a location in it and gets back WebP without one. |
| Paginated results | 24 items a page, never more than 50. The next page starts after the last item seen, so new posts do not cause repeats. | A test adds an item between page 1 and page 2 and finds no duplicate. |
| No N+1 queries | An N+1 bug means one query for the list, then one more for every card. Handback loads the list, then the photos, categories and places for all its items in one query each, however long the list is. | A test counts queries for 24 items and for 48. Both counts must match. |
| Brotli compression | JavaScript and CSS are compressed once at build time. API replies are compressed as they are sent, using Express’s `compression` package, which [supports Brotli](https://expressjs.com/en/resources/middleware/compression). Photos are skipped because WebP is already compressed. | The reply header says `content-encoding: br`. |

Build the slow N+1 version first and save its trace. The before-and-after picture is the best evidence that the fix worked.

## Interface: 6 requirements

| Requirement | How it works in Handback | How to prove it |
| --- | --- | --- |
| Skeleton loaders | Grey shapes the exact size of the real cards, item page and desk queue. | Slow the network in the browser and watch each page load. |
| Optimistic UI with rollback | Tapping Save fills the bookmark at once. If the server refuses or times out, the bookmark empties again and a message offers Retry. Claims are not optimistic, because staff must decide them. | A browser test forces an error and expects the bookmark to go back. |
| No layout shifts | Each photo’s width and height are stored, so its space is held before it loads. Messages float over the page instead of pushing it down. | A browser test measures a layout shift score (CLS) under 0.1. |
| Responsive layouts | One column on phones, two on tablets, four on laptops. Filters open from the bottom on phones. The desk queue turns from a table into cards. | Browser tests run at 360, 768 and 1280 px and find no sideways scrolling. |
| Proper empty states | Each empty screen says why it is empty and what to do next, as listed below. | A browser test opens each screen with no data. |
| Smooth page transitions | The card photo grows into the item page photo in about 200 ms, using the browser’s View Transitions feature, [supported by all major browsers since October 2025](https://web.dev/blog/same-document-view-transitions-are-now-baseline-newly-available). Older browsers just change page. | Turn on “reduce motion” on the device and the animation is gone. |

### Empty states

| Where | Message | Button |
| --- | --- | --- |
| No items posted yet | Nothing has been handed in yet. | Post a found item |
| Search finds nothing | No items match “blue bottle”. | Clear search |
| My claims | You have not claimed anything. | Browse items |
| My posts | You have not posted anything. | Post a found item |
| My saved items | Save an item to find it here later. | Browse items |
| Desk queue | Every claim has been decided. | None |

A failed load is an error, not an empty state. It says “We could not load the items” and offers Try again.

## Reliability: 7 requirements

| Requirement | How it works in Handback | How to prove it |
| --- | --- | --- |
| Automated backups and a tested restore | GitHub Actions dumps the database every night, encrypts it, and stores it in a separate private bucket for 30 days. Photos are copied to that bucket weekly. A weekly job restores the newest dump into an empty database and checks row counts and dates. | The restore job passes. Write down how long a full restore takes. |
| Structured logging | Pino writes one JSON line per request: time, level, request ID, user ID, route, status and duration. Passwords, cookies, hidden details and claim proofs are removed. | A test logs in and confirms the password is not in the log. |
| OpenTelemetry tracing | Each request records its steps: Express, Postgres, Redis and photo conversion. Log lines carry the same trace ID, so a slow log line leads straight to its trace. | Open one Browse request in Grafana and see every query in it. |
| API timeouts | Every wait has a limit, listed below. Each inner limit is shorter than the one around it, so people see a clear message instead of a hang. | A test makes the database sleep and gets a clean error in time. |
| Integration tests | Vitest and Supertest run against real Postgres and Redis in Docker. Playwright runs three full journeys: post to return, search with no result, and a save that fails. | A pull request cannot merge while a test fails. |
| Automated rollbacks | GitHub Actions deploys only after tests pass, then checks the health route and the Browse page, and watches errors for 10 minutes. If anything fails, it calls [Render’s rollback endpoint](https://render.com/docs/rollbacks) with the last good version. If Render has already deleted that build, the old commit is deployed again. | Deploy a broken version on purpose and time the recovery. |
| p95 API latency | p95 is the time that 95 of 100 requests beat. Grafana shows it per route and sends an alert when a route stays over target for 10 minutes. | Run a k6 load test and save the dashboard. |

A rollback restores code, not the database. Each release may therefore only add columns or tables, and old ones are removed one release later.

### Timeouts

| Wait | Limit |
| --- | --- |
| Browser waiting for the API | 10 s, or 30 s for photo uploads |
| Server handling a request | 8 s, or 25 s for photo uploads |
| Photo storage call | 10 s |
| Email call | 5 s |
| Postgres query | 3 s |
| Redis call | 200 ms |

### Starting p95 targets

| Route | Target |
| --- | --- |
| One item | 200 ms |
| Browse and search | 300 ms |
| Claim an item | 400 ms |
| Log in (slow on purpose, because of Argon2id) | 800 ms |
| Post an item with photos | 4 s |

These targets are starting guesses. Reset them after the first week of real traffic.

## What was measured

Measured on a laptop on 28 December 2026, with 5,000 made-up items and the server running in Docker. These are not numbers from the live site.

| What | Before | After |
| --- | --- | --- |
| Browse list, N+1 fixed | 73 queries, p95 75 ms | 4 queries, p95 5 ms |
| Browse page, cache off and on | p95 45 ms | p95 12 ms |
| One item, cache off and on | p95 9.8 ms | p95 2.9 ms |
| Categories and places, cache off and on | median 2.8 ms, p95 4.3 ms | median 1.9 ms, p95 4.1 ms |

- **Load test (k6, 50 seconds, 9 requests a second):** p95 was 15 ms for Browse, 24 ms for search and 13 ms for one item. No request failed.
- **Memory:** 6 people each posting 3 photos of 6 MB at the same moment used at most 367 MB of the 512 MB. Two photos are converted at a time, and the rest wait on disk.
- **Layout shift:** 0.002 on Browse and under 0.001 on the item page.
- **Backup:** a restore into an empty database took 5 seconds with 30 items.

Render's free server has about a tenth of a processor core, so the same server was also tried with that limit. Browse took about 0.1 s and logging in 1 to 3 s. A post with one photo took 4 to 5 s and with three photos 5.4 s. Starting up took 78 s. Expect the log in and photo targets to be missed on the free plan.

## Only when users grow: ask first

None of these six is part of version 1. When a signal below shows up, whoever is building stops and asks Sambhavi, and starts only after a yes.

| Item | Signal to watch for | What would change | Go-ahead |
| --- | --- | --- | --- |
| Keep servers stateless | A second server is about to be added | Move the hourly clean-up job out of the server and check that nothing is kept in its memory | Not asked yet |
| Horizontal scaling | p95 stays over target for a week after slow queries are fixed | Run two or more copies of the server, which needs a paid Render plan | Not asked yet |
| Load balancing | Same moment as the second copy | Spread requests across the copies and skip any that fail the health check | Not asked yet |
| Job queue | Photo uploads often take over 4 s, or emails go missing | Photo conversion and emails move to a separate worker | Not asked yet |
| Circuit breakers | A storage or email outage slows Handback more than once | After repeated failures, stop calling that service for a short time | Not asked yet |
| Idempotency keys | Double taps or retries create duplicate posts, or a job queue is added | Each request carries a unique key and the server ignores repeats | Not asked yet |

Version 1 already keeps sessions in Postgres and rate-limit counts in Redis. That is not early scaling work: without it, every deploy would log everyone out and reset the limits.

## Build order

Each stage ends with something that works and can be shown. Monitoring and rollback come first, because every later stage uses them.

1. **Foundation.** Repo, Docker, tests on every pull request, health route, logging, tracing, deploy and automatic rollback. Done when a broken deploy undoes itself.
2. **Accounts.** Sign up, log in, password reset, sessions, roles, rate limits. Done when the test that tries every route as every role passes.
3. **Items.** Post, photo conversion, Browse, search, paging. Done when a visitor can find an item posted from a phone.
4. **Claims.** Claim, desk queue, approve, reject, return, audit log. Done when one item goes from post to return.
5. **Polish.** Skeletons, empty states, optimistic save, transitions, all screen sizes. Done when the browser tests pass at three widths.
6. **Speed.** Measure first, then fix N+1 queries, add the cache, and compare. Done when before and after numbers are written down.
7. **Safety net.** Nightly backup, weekly test restore, p95 alerts. Done when a restore has worked from a real backup.
8. **Real users.** Open it to one hostel, class or club. Done when a real lost item has gone back to its owner.

If time runs short, cut the admin screens first and set roles directly in the database.

## Accounts and cost

Version 1 can run on free plans. Limits were checked on 27 December 2026.

| Service | Free plan | Watch out for |
| --- | --- | --- |
| [Render](https://render.com/docs/free) (server) | 750 hours a month | Sleeps after 15 quiet minutes and takes about a minute to wake |
| [Neon](https://neon.com/faqs/free-plan-limits-and-quotas) (Postgres) | 1 GB storage, 100 compute hours a month | Can only rewind 6 hours, so the nightly backup matters |
| [Upstash](https://upstash.com/pricing/redis.md) (Redis) | 250 MB, 500,000 commands a month | Each page view uses several commands |
| [Cloudflare R2](https://developers.cloudflare.com/r2/pricing/index.md) (photos) | 10 GB storage | Check at sign-up whether it asks for a card |
| [Resend](https://www.resend.com/pricing.md) (email) | 3,000 emails a month, 100 a day | Needs a domain you own to email other people |
| [Grafana Cloud](https://grafana.com/products/cloud/free-tier) (monitoring) | Logs, traces and metrics kept for 14 days | Save screenshots of important results |
| GitHub Actions (tests, backups) | Free for public repos | In a public repo, [scheduled jobs stop after 60 days without activity](https://docs.github.com/en/enterprise-server@3.0/actions/learn-github-actions/usage-limits-billing-and-administration), so set an alert for a missed backup |

One domain covers the site, the photo addresses and the emails. Students can get one free for the first year through the [GitHub Student Developer Pack](https://name.com/partner/github-students); it renews at the normal price.

On the free server, leave the wake-up request out of the p95 figure, or it will hide the real speed. Before a live demo, open the site a few minutes early.

## How to explain it

**In one breath:** “Handback is a lost-and-found site for my campus. You post what you found, the owner claims it by describing a detail the photo does not show, and desk staff hand it back.”

### Likely interview questions

| Question | Short answer |
| --- | --- |
| How do you know a claim is real? | The finder records a hidden detail. Staff compare it with the claimant’s proof, and members never see it. |
| What if two claims are approved at the same moment? | The database allows one approved claim per item, so the second approval fails. |
| Why not cache everything? | Searches vary too much to repeat, and private data should not sit in a shared cache. I kept only what the numbers supported. |
| What was your N+1 bug? | The list made extra queries for every card. I joined them into one query, and a test now counts queries. |
| What happens when a deploy goes wrong? | The pipeline checks the live site and puts the last good version back by itself. |
| How do you know your backups work? | One is restored into an empty database every week and checked. |
| Why no queue or load balancer? | One server handles the traffic so far. Each scaling step has a signal that would justify it. |

### Resume lines to fill in

Replace each blank with a number measured on the live site.

- Built and deployed a campus lost-and-found used by \_\_\_ students, with four access levels and proof-based claims.
- Cut p95 Browse latency from \_\_\_ ms to \_\_\_ ms by removing N+1 queries and caching the first page in Redis.
- Automated rollbacks that recover from a bad deploy in \_\_\_ minutes, and weekly test restores that finish in \_\_\_ minutes.
