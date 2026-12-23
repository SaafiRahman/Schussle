---
tags: [design]
updated: 2026-12-13
---
# Accounts (optional email sign-in)

**Status:** live since 2026-12-13 (`ACCOUNT.live` in config.ts switches it off). The user tested saving and signing back in with real emails.

- Nobody has to sign in. Players start with an anonymous account; saving puts their email on that same account, so nothing moves.
- Email + code, no password. Google left for later: it usually refuses to sign in inside TikTok's own browser.
- One email box does both jobs: a new email saves this skier, a known one signs in. If this device has a named skier too, it asks first ("Switch skier?"), because the old one is lost.
- Signing in brings back name, coins, titles, what you own, your outfit (from your latest run) and today's best with its ghost.
- Leaving to read the email can reload the game (TikTok): it comes back to the code box for an hour (`skidle.codeSent`).
- Under 13: month and year of birth are asked first, checked on the device and not kept. Too young = play on without an account.
- Where: Settings → Account, the first-visit popup, and a "Save your progress" button after a run that set a best (once a day).
- Privacy page: `public/privacy.html`. Contact: hello@schussle.com, forwarded by Spaceship (Domain Manager → Email Forwarding) to the user's own inbox (set up 2026-12-13).
- Code: `src/account.ts` (popup), the sign-in calls in `src/net/online.ts`, `fetchBest` / `offerSave` in `src/main.ts`. No database change.

## Setup (the user, once)
The database key can't change sign-in settings (403), so this is by hand.
1. An email service (e.g. Resend): add schussle.com, copy its DNS records to where the domain is managed, wait until it says verified, make a key.
2. Supabase → Authentication → SMTP settings: turn on custom SMTP with the service's details. Sender e.g. `hello@schussle.com`, name `Schussle`.
3. Supabase → Authentication → Email templates. The code must be in both of these (no link in them):
   - **Change email address** (saving) and **Magic link** (signing in). Subject: `Your Schussle code`. Body:
     `<h2>Your Schussle code</h2><p style="font-size:32px;font-weight:800;letter-spacing:4px">{{ .Token }}</p><p>Type it into the game. It works for one hour. If you didn't ask for it, ignore this email.</p>`
4. Email provider settings: code length 6, expiry 3600 seconds. Rate limits: raise emails per hour before advertising.

All done 2026-12-13. **Before advertising:** raise the emails per hour (Supabase → Authentication → Rate Limits; 30 by default with your own email service). Resend's free plan also stops at 100 emails a day and 3,000 a month.

See [[Cosmetics and Economy]] (the supporter pack needs this), [[Decisions]].

## Who saves, and why it matters (2026-12-21)
- **37 accounts saved with an email** (all confirmed) out of ~4,570 player ids: 35 players plus Bubby (the user) and star (friend). 30 of them saved on Dec 20–21, during the traffic spike. Includes regulars: pister, pizzaboy, martijn, lana. 3 saved without ever picking a name.
- **They are the core players** (user, 2026-12-21). Named players who joined by Dec 19: saved ones averaged 5.1 days played, 89% came back a second day, 56% played in the last 2 days; not saved: 1.4 days, 20%, 15% (9 vs 124 players, small sample; check again in a week).
- **Keep in mind** (user: "keep those things in mind"):
  - Ask at the right moment: a gentle "Save your progress" nudge on a player's second day, or after a first podium or title, rather than early. Not built yet.
  - When deciding things, think of these players first: they read patch notes, send feedback and are the natural first members of the [[Open Questions|Discord server]].
- Check: `auth.users` where `not is_anonymous` (never share their emails).
