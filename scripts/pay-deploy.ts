// Put the payment function (supabase/functions/pay) online, and tell Stripe where to report payments.
//
// Needs in .env.local (git-ignored):
//   SUPABASE_ACCESS_TOKEN=sbp_...
//   STRIPE_SECRET_KEY=sk_test_...      test key: only PAY_TESTERS can "buy", with Stripe's test cards
//   PAY_TESTERS=you@example.com        (test only) emails with a saved skier, comma separated
// A live key (sk_live_ or rk_live_) is refused unless you add --live, so real sales never start by accident.
//
// Usage: npm run pay:deploy
import { existsSync, readFileSync } from 'node:fs';

const env = existsSync('.env.local') ? readFileSync('.env.local', 'utf8') : '';
const read = (k: string) => new RegExp(`^\\s*${k}\\s*=\\s*"?([^"\\r\\n]*?)"?\\s*$`, 'm').exec(env)?.[1] ?? '';
const token = read('SUPABASE_ACCESS_TOKEN'), key = read('STRIPE_SECRET_KEY'), testers = read('PAY_TESTERS');
const stop = (why: string): never => {
  console.error(`pay: ${why}`);
  process.exit(1);
};
if (!token || !key) stop('SUPABASE_ACCESS_TOKEN and STRIPE_SECRET_KEY have to be in .env.local.');
const live = /^(sk|rk)_live_/.test(key);
if (live && !process.argv.includes('--live')) stop('that is a live Stripe key: real money. Add --live if you mean it.');
if (!live && !/^(sk|rk)_test_/.test(key)) stop('STRIPE_SECRET_KEY should start with sk_test_ or rk_test_ (or sk_live_ / rk_live_).');
if (!live && !testers) stop('add PAY_TESTERS=your@email to .env.local: the only one who may buy with test cards.');

const ref = /https:\/\/([a-z0-9]+)\.supabase\.co/.exec(readFileSync('src/net/online.ts', 'utf8'))![1];
const hookUrl = `https://${ref}.supabase.co/functions/v1/pay/hook`;

async function supabase(path: string, init: RequestInit): Promise<void> {
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/${path}`, { ...init, headers: { authorization: `Bearer ${token}`, ...(init.headers ?? {}) } });
  if (!res.ok) stop(`Supabase ${path} failed (${res.status}): ${(await res.text()).slice(0, 300)}`);
}
async function stripe(method: string, path: string, form: string[][] = []): Promise<{ data: { id: string; url: string }[]; secret: string }> {
  const res = await fetch(`https://api.stripe.com/v1/${path}`, {
    method,
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/x-www-form-urlencoded' },
    body: method === 'POST' ? new URLSearchParams(form).toString() : undefined,
  });
  const d = await res.json();
  if (!res.ok) stop(`Stripe ${path} failed: ${d?.error?.message ?? res.status}`);
  return d;
}

// 1. The function. It checks who's calling by itself (Stripe has no Supabase sign-in).
const form = new FormData();
form.append('metadata', JSON.stringify({ name: 'pay', entrypoint_path: 'index.ts', verify_jwt: false }));
form.append('file', new Blob([readFileSync('supabase/functions/pay/index.ts', 'utf8')], { type: 'application/typescript' }), 'index.ts');
await supabase('functions/deploy?slug=pay', { method: 'POST', body: form });
console.log('pay: function online');

// 2. Stripe's reports. Their secret is only shown when made, so an old one for this address is replaced.
for (const w of (await stripe('GET', 'webhook_endpoints?limit=100')).data) if (w.url === hookUrl) await stripe('DELETE', `webhook_endpoints/${w.id}`);
const hook = await stripe('POST', 'webhook_endpoints', [
  ['url', hookUrl],
  ['api_version', '2025-03-31.basil'],
  ...['checkout.session.completed', 'checkout.session.async_payment_succeeded', 'charge.refunded', 'charge.dispute.closed'].map((e) => ['enabled_events[]', e]),
]);

// 3. The function's secrets.
await supabase('secrets', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify([
    { name: 'STRIPE_SECRET_KEY', value: key },
    { name: 'STRIPE_WEBHOOK_SECRET', value: hook.secret },
    { name: 'PAY_TESTERS', value: live ? '' : testers },
  ]),
});
console.log(`pay: connected to Stripe (${live ? 'LIVE, real money' : 'test mode'})`);
