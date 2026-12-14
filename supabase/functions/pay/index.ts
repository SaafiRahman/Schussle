// The supporter pack's payments: a Supabase Edge Function, the only code that has the Stripe key.
//   POST /pay/checkout  from the game, signed in: makes a Stripe Checkout page and returns its address.
//   POST /pay/hook      from Stripe: a payment came in (give the pack) or was refunded (take it back).
// Who owns what is decided in the database (pay_start, pay_done, pay_undone in schema.sql).
// Put online with npm run pay:deploy. No libraries: plain requests to Stripe and Supabase.

interface Env {
  STRIPE_SECRET_KEY: string;
  STRIPE_WEBHOOK_SECRET: string;
  PAY_TESTERS?: string; // emails that may "buy" while the key is a test key (comma separated)
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
}

const SITE = 'https://schussle.com';
const ORIGINS = [SITE, 'https://www.schussle.com', 'http://localhost:5173'];
const STRIPE_VERSION = '2025-03-31.basil';
const TAX_CODE = 'txcd_10201000'; // video games, bought once, yours for good
const HOOK_TOLERANCE = 300; // seconds a webhook's signature stays good

const isTest = (env: Env) => !env.STRIPE_SECRET_KEY.startsWith('sk_live_') && !env.STRIPE_SECRET_KEY.startsWith('rk_live_');

function reply(body: unknown, status = 200, origin: string | null = null): Response {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (origin && ORIGINS.includes(origin)) {
    headers['access-control-allow-origin'] = origin;
    headers['access-control-allow-headers'] = 'authorization, apikey, content-type';
    headers['access-control-allow-methods'] = 'POST';
    headers.vary = 'Origin';
  }
  return new Response(status === 204 ? null : JSON.stringify(body), { status, headers });
}

async function stripe<T>(env: Env, path: string, form: Record<string, string>, idempotency?: string): Promise<T> {
  const res = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
      'stripe-version': STRIPE_VERSION,
      'content-type': 'application/x-www-form-urlencoded',
      ...(idempotency ? { 'idempotency-key': idempotency } : {}),
    },
    body: new URLSearchParams(form).toString(),
  });
  const d = await res.json();
  if (!res.ok) throw new Error(`Stripe ${path}: ${d?.error?.message ?? res.status}`);
  return d as T;
}

/** A database function only the server may call. */
async function db<T>(env: Env, fn: string, args: Record<string, unknown>): Promise<T> {
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify(args),
  });
  if (!res.ok) throw new Error(`Database ${fn}: ${res.status} ${(await res.text()).slice(0, 200)}`);
  return (await res.json()) as T;
}

async function checkout(req: Request, env: Env): Promise<Response> {
  const origin = req.headers.get('origin');
  if (req.method === 'OPTIONS') return reply(null, 204, origin);
  const back = origin && ORIGINS.includes(origin) ? origin : SITE;
  // Who's asking: the sign-in token is checked by Supabase, never trusted as it is.
  const auth = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: env.SUPABASE_ANON_KEY, authorization: req.headers.get('authorization') ?? '' },
  });
  if (!auth.ok) return reply({ error: 'signin' }, 401, origin);
  const user = (await auth.json()) as { id: string; email?: string };
  if (!user.email) return reply({ error: 'email' }, 200, origin); // has to be saved first, or the pack could be lost
  if (isTest(env)) {
    const testers = (env.PAY_TESTERS ?? '').toLowerCase().split(',').map((s) => s.trim());
    if (!testers.includes(user.email.toLowerCase())) return reply({ error: 'closed' }, 200, origin);
  }
  const s = await db<{ state: string; price: number; currency: string }>(env, 'pay_start', { p_user: user.id });
  if (s.state !== 'ok') return reply({ error: s.state }, 200, origin); // 'name' or 'owned'
  const session = await stripe<{ url: string }>(env, 'checkout/sessions', {
    mode: 'payment',
    'managed_payments[enabled]': 'true', // Stripe is the seller: it handles tax, fraud and disputes
    client_reference_id: user.id,
    customer_email: user.email,
    'metadata[user]': user.id,
    'payment_intent_data[metadata][user]': user.id,
    'line_items[0][quantity]': '1',
    'line_items[0][price_data][currency]': s.currency,
    'line_items[0][price_data][unit_amount]': String(s.price),
    'line_items[0][price_data][product_data][name]': 'Schussle Supporter Pack',
    'line_items[0][price_data][product_data][description]': 'Phoenix outfit, Blaze trail and a flame by your name. Looks only. One payment.',
    'line_items[0][price_data][product_data][tax_code]': TAX_CODE,
    success_url: `${back}/?pack=thanks`,
    cancel_url: `${back}/?pack=back`,
  });
  return reply({ url: session.url }, 200, origin);
}

/** Really from Stripe? The signature is over the exact bytes, with a secret only Stripe and we know. */
export async function signed(body: string, header: string | null, secret: string, now = Date.now() / 1000): Promise<boolean> {
  const parts = (header ?? '').split(',').map((p) => p.trim().split('='));
  const t = Number(parts.find(([k]) => k === 't')?.[1]);
  if (!secret || !Number.isFinite(t) || Math.abs(now - t) > HOOK_TOLERANCE) return false;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  for (const [k, v] of parts) {
    if (k !== 'v1' || !/^[0-9a-f]{64}$/.test(v)) continue;
    const bytes = Uint8Array.from(v.match(/../g)!, (h) => parseInt(h, 16));
    if (await crypto.subtle.verify('HMAC', key, bytes, enc.encode(`${t}.${body}`))) return true;
  }
  return false;
}

interface Session { id: string; payment_status: string; payment_intent: string; amount_total: number; currency: string; client_reference_id: string | null; metadata?: { user?: string } }
interface Charge { payment_intent: string | null; refunded: boolean; metadata?: { user?: string } }
interface Dispute { payment_intent: string | null; status: string }

async function hook(req: Request, env: Env): Promise<Response> {
  const body = await req.text();
  if (!(await signed(body, req.headers.get('stripe-signature'), env.STRIPE_WEBHOOK_SECRET))) return reply({ error: 'signature' }, 400);
  const e = JSON.parse(body) as { type: string; livemode: boolean; data: { object: unknown } };
  if (e.livemode === isTest(env)) return reply({ ignored: 'mode' }); // a test payment never counts as a real one, or the other way round
  if (e.type === 'checkout.session.completed' || e.type === 'checkout.session.async_payment_succeeded') {
    const s = e.data.object as Session;
    const user = s.client_reference_id ?? s.metadata?.user;
    if (!user || s.payment_status !== 'paid') return reply({ ignored: 'not paid' }); // slow payment methods finish with the second event
    const r = await db<string>(env, 'pay_done', {
      p_session: s.id, p_user: user, p_payment: s.payment_intent, p_amount: s.amount_total, p_currency: s.currency, p_test: !e.livemode,
    });
    // Bought twice (two tabs), or the account is gone: give that money back.
    if (r === 'duplicate' || r === 'nobody') await stripe(env, 'refunds', { payment_intent: s.payment_intent }, `back-${s.id}`);
    return reply({ ok: r });
  }
  if (e.type === 'charge.refunded') {
    const c = e.data.object as Charge;
    if (!c.refunded || !c.payment_intent) return reply({ ignored: 'partial' });
    return undone(env, c.payment_intent, !!c.metadata?.user);
  }
  if (e.type === 'charge.dispute.closed') {
    const d = e.data.object as Dispute;
    if (d.status !== 'lost' || !d.payment_intent) return reply({ ignored: d.status });
    return undone(env, d.payment_intent, false);
  }
  return reply({ ignored: e.type });
}

async function undone(env: Env, payment: string, ours: boolean): Promise<Response> {
  const r = await db<string>(env, 'pay_undone', { p_payment: payment });
  // Ours, but the payment itself hasn't arrived here yet: an error makes Stripe send this again later.
  return r === 'unknown' && ours ? reply({ error: 'too early' }, 409) : reply({ ok: r });
}

export async function handle(req: Request, env: Env): Promise<Response> {
  const path = new URL(req.url).pathname;
  try {
    if (path.endsWith('/checkout') && (req.method === 'POST' || req.method === 'OPTIONS')) return await checkout(req, env);
    if (path.endsWith('/hook') && req.method === 'POST') return await hook(req, env);
    return reply({ error: 'not found' }, 404);
  } catch (err) {
    console.error(err); // shows in Supabase's function logs; the caller only hears that it failed
    return reply({ error: 'failed' }, 500, req.headers.get('origin'));
  }
}

// On Supabase (the tests call handle() themselves).
const deno = (globalThis as { Deno?: { serve(h: (r: Request) => Promise<Response>): void; env: { toObject(): Record<string, string> } } }).Deno;
deno?.serve((r) => handle(r, deno.env.toObject() as unknown as Env));
