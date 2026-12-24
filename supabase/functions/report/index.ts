// The daily analytics email: a Supabase Edge Function. pg_cron calls it every night at 12:30 am US Eastern (scripts/report-deploy.ts
// sets that up); it asks the database for yesterday's numbers (daily_report in supabase/report.sql), lays
// them out (email.ts) and sends them with Resend. Put online with npm run report:deploy.
//   POST /report  { day?: 'YYYY-MM-DD' }  with header x-report-key: REPORT_KEY. No day = yesterday (US Eastern).
import { email, subject } from './email.ts';

declare const Deno: { env: { get(k: string): string | undefined }; serve(h: (req: Request) => Promise<Response>): void };
const env = (k: string) => Deno.env.get(k) ?? '';

Deno.serve(async (req) => {
  if (req.method !== 'POST' || !env('REPORT_KEY') || req.headers.get('x-report-key') !== env('REPORT_KEY')) return new Response('no', { status: 403 });
  const asked = ((await req.json().catch(() => ({}))) as { day?: string }).day;
  const et = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
  const day = asked && /^\d{4}-\d{2}-\d{2}$/.test(asked) ? asked : new Date(Date.parse(`${et}T12:00:00Z`) - 864e5).toISOString().slice(0, 10);

  const key = env('SUPABASE_SERVICE_ROLE_KEY');
  const db = await fetch(`${env('SUPABASE_URL')}/rest/v1/rpc/daily_report`, {
    method: 'POST', headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify({ p_day: day }),
  });
  if (!db.ok) return new Response(`database ${db.status} ${(await db.text()).slice(0, 200)}`, { status: 500 });
  const r = await db.json();

  const sent = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${env('RESEND_API_KEY')}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: env('REPORT_FROM') || 'Schussle <onboarding@resend.dev>', to: env('REPORT_TO').split(','), subject: subject(r), html: email(r) }),
  });
  const text = await sent.text();
  return new Response(sent.ok ? `sent ${day}` : `email ${sent.status} ${text.slice(0, 300)}`, { status: sent.ok ? 200 : 502 });
});
