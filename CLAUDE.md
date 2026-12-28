# Handback: how we work

Handback is a campus lost-and-found website. SPEC.md describes it.
I am Sambhavi. I am building this with you, and I need to be able to explain every part in an interview.

## I make the decisions

- SPEC.md is a proposal, not a final plan. My 26 requirements (the Security, Speed,
  Interface and Reliability tables) stay. Everything else is open.
- Ask me before choosing anything: the name, colours, fonts, layout, wording, screens,
  features, libraries, database tables, API shape and hosting.
- For each choice, give me 2 or 3 options, say what each costs, and say which you would pick.
  Then wait. Do not treat silence or "continue" on another topic as a yes.
- For anything visual, show me real options I can look at (small HTML mockups or
  screenshots) before writing the real screen. Never choose a look from a description alone.
- When I change something, update SPEC.md in the same push.

## One block at a time

A block is one small piece that works on its own, such as "log in" or "the item card".
For every block:

1. Say what you are about to build and ask the open questions.
2. Build only that block.
3. Run its tests and show me the result. Show screenshots if it changes a screen.
4. Explain the code in plain words: what each file does and why.
5. Commit and push to GitHub. Do this after every block without asking again.
6. Wait for me before starting the next block.

## Git

- Small commits with clear messages. One block is at least one commit.
- Never force-push, rewrite history or change commit dates.
- Never add Claude attribution: no "Co-Authored-By: Claude" or "Generated with Claude Code" lines in commits or pull requests.
- Never commit secrets or `.env` files. Check before every push.
- If tests fail, tell me and fix them before pushing.

## Ask me first, always

Do not start any of these without my yes: stateless servers, horizontal scaling,
load balancing, a job queue, circuit breakers, idempotency keys.
Also ask before anything that costs money or creates an account.

## Things to watch

- Render's free server has 512 MB of memory. Several large photo uploads at once can
  use nearly all of it, so measure this and limit how many are converted together.
- Run `npm audit` after installing packages.
- Say clearly what you have not tested.
