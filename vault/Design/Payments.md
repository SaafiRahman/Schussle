---
tags: [design]
updated: 2026-12-14
---
# Payments (supporter pack)

**Status (2026-12-14):** on sale with real money (`SUPPORTER.live` is on). Stripe's account is verified: payments and payouts active. In test mode a purchase gave the pack and its refund took it away again; the user's first real purchase worked.

- $4.99 once (`SUPPORTER.price`): Phoenix helmet, jacket and skis, Blaze trail, a flame by your name, every past mountain. From live mode on also: making private matches ([[Live Mode]]), for earlier buyers too. Never coins, globes or speed.
- **Stripe Checkout with Managed Payments:** Stripe is the seller and handles tax, fraud and disputes (3.5% on top of the normal fee). The receipt says Link. Stripe may refund within 60 days by itself.
- **Screen:** the Supporter tab in Customize. The skier tries the whole set on. A locked pack item leads there too.
- **Flow:** GET IT → needs a saved email ([[Accounts]]) and a name → Stripe's page → back to `/?pack=thanks`, which waits until the server has the payment.
- **Server:** `supabase/functions/pay` (one function, no libraries). `/checkout` makes the payment page, `/hook` hears from Stripe. The database decides: `pay_start`, `pay_done`, `pay_undone`, tables `purchases` and `pack_items` in `schema.sql`.
- A second payment by the same player is refunded by itself. A full refund or a lost dispute takes the pack away.
- **Test key:** only the emails in `PAY_TESTERS` can buy, so nobody gets the pack with a fake card.
- Pages: `public/terms.html` (14-day refunds), `public/privacy.html`.

## Putting it online
0. The Supabase token needs read and write for Database, Edge Functions and Edge function secrets (it expires; make a new one when a command says it isn't allowed).
1. `npm run db`, then `npm run pay:deploy` (needs `STRIPE_SECRET_KEY` and `PAY_TESTERS` in `.env.local`). Try it locally with `?supporter=buy` and card 4242 4242 4242 4242.
2. Going live: finish Stripe's live account, put the live key (`sk_live_` or `rk_live_`) in `.env.local`, delete test purchases, `npm run pay:deploy -- --live`, set `SUPPORTER.live` to true, push. Done 2026-12-14, with a restricted key ("full access, except sensitive operations": it can't pay out or move money).
3. To stop selling: set `SUPPORTER.live` to false and push. This also hides the pack's items from people who bought it.

See [[Cosmetics and Economy]], [[Decisions]], [[Skins Integration]].
