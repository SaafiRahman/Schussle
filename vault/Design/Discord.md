---
tags: [design]
updated: 2026-12-24
---
# Discord

**Status (2026-12-24):** server set up; nightly results live (first post due 12:30 am ET on Dec 25). "Post to Discord" in the game is built and its server part is live; the button waits for the next release. The invite link never expires (made 2026-12-26, `SOCIALS.discord` in `src/config.ts`): on the menu, in Settings and in the 1.3 patch notes popup.

## The server
- Information: `#welcome-and-rules`, `#announcements`. The mountain: `#daily-results`, `#records`. All four read-only.
- Text Channels: `#general`, `#off-topic`, `#replays`. Help make the game: `#ideas`, `#bugs`. Voice: Lounge.
- `scripts/discord-setup.ts` makes what's missing and never changes or deletes what's there. It needs `DISCORD_BOT_TOKEN` in `.env.local`. Webhook addresses are saved there as `DISCORD_HOOK_…`; anyone who has one can post, so they stay secret.
- `#announcements` and `#records` have webhooks, but nothing posts to them by itself. Updates go to `#announcements` by hand (last: 1.5 and 1.5.4, 2027-01-02, no @everyone).

## Roles (2026-12-25)
- **Supporter** (flame orange): bought the supporter pack. **Schussler** (light blue): plays the game. Both get their own group in the member list and no extra permissions: looks only, like the pack itself.
- Made by `scripts/discord-setup.ts`. The bot can't reorder roles: its own sits at the bottom.
- **Schussler is automatic** (user, live since 2026-12-26): every minute the `discord-roles` job gives it to members with no role at all, so roles set by hand are never undone. Needs Server Members Intent on in the bot's settings (it is). The bot's key is in the function's secrets. Off: `select cron.unschedule('discord-roles')`. Not seen giving a real role yet.
- Supporter is given by hand for now. Automatic needs a "Connect Discord" button in the game, so the server knows who paid (and takes the role back on a refund). Not built.

## Nightly results
- 12:30 am ET (again at 12:45 if that failed): yesterday's top 3, how many played, and today's mountain with its weather and medal times. Each day is posted once at most (`discord_posts`).
- See a day's post without sending it: `node --experimental-strip-types --no-warnings scripts/discord.ts [date]`.

## While the day is on (live since 2026-12-26, just after midnight ET)
- **#records:** a new #1, from 20 finishers on, at most one post every 15 minutes (first place changed 11 to 31 times a day, Dec 20 to 25). The watch link only if the player lets everyone watch.
- **#daily-results:** 11 pm ET, one hour left, the top 3 and the gaps. No pings.
- **#dev-feeds** (private: owner and bot only): feedback as it comes in, starting from the switch-on. Never the contact details, only that they left some.
- `discord_due()` runs every minute in the database and calls the function only when there's something. Put online by `scripts/discord-deploy.ts` from the main folder. Switch off: `select cron.unschedule('discord-watch')`. No extra cost: the check runs inside the database. Tested in PGlite with a fake Discord.
- Not built: patch notes to `#announcements`, a fun fact in the nightly post, a Sunday wrap-up.

## Posting a run
- **Post to Discord** on the finish screen, and next to Compare while watching your own best run of today. Only today's mountain (user, 2026-12-24).
- The game only sends the day. The server looks up the run and writes the post, so times and text can't be made up. Each time once, one a minute, five a day (`discord_shares`).
- The title opens the replay and keeps working after the day; the race link is for that day only. The link carries the player's share code, so it also works for private and friends-only replays: they chose to post it.

## Video in the post: not done
- User wanted the replay as a video in the channel, automatic. Filmed by the player's browser, anyone could upload any video as Schussle, so it would have to be filmed by us from the stored run.
- Tried on GitHub's free machines (no graphics card): 0.46 s a frame at 480p, about 10 minutes for a 42 s run. The user wants it close to instant, so links it is.
- A rented graphics card could probably do it in under a minute (the user's laptop films at about 10 ms a frame). The script is on the local branch `clip-test`.

## Files
`supabase/discord.sql`, `supabase/functions/discord`, `scripts/discord-deploy.ts` (puts both online; run it from the main folder, where `.env.local` is). Not part of `npm run db`.
