import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import postgres from 'postgres';

const local = process.argv.includes('--local-test') && !process.env.VERCEL;
if (!local && process.env.VERCEL_ENV !== 'production') process.exit(0);
let sql;
let stage = 'configuration';
try {
  const url = new URL(process.env.DATABASE_URL.replace('postgresql+psycopg:', 'postgresql:'));
  if (local) {
    if (url.hostname !== '127.0.0.1' || url.pathname !== '/odc_release') throw Error();
  } else {
    const ref = new URL(process.env.VITE_SUPABASE_URL).hostname.split('.')[0];
    if (process.env.VERCEL_PROJECT_ID !== 'prj_Mi1DnY5wfuHpXoLYtVxgzbG1yQsI' ||
      !(url.hostname === 'db.' + ref + '.supabase.co' ||
        (url.hostname.endsWith('.pooler.supabase.com') && url.username.endsWith('.' + ref)))) throw Error();
  }
  stage = 'migration checksum';
  const migration = readFileSync(new URL('../../supabase/migrations/20261216110000_invoice_mail.sql', import.meta.url), 'utf8');
  if (createHash('sha256').update(migration).digest('hex') !== '97cff61a5526ae6d5c56c9e0f6585df00aff69eda74bcc652f13f2f0f4f0a625') throw Error();
  stage = 'connection';
  sql = postgres({ host:url.hostname, port:Number(url.port || 5432), database:url.pathname.slice(1),
    username:decodeURIComponent(url.username), password:decodeURIComponent(url.password),
    max:1, ssl:local ? false : 'require', prepare:false, connect_timeout:15, onnotice:()=>{} });
  await sql.begin(async tx => {
    stage = 'schema check';
    await tx`set local lock_timeout='5s'`;
    await tx`set local statement_timeout='30s'`;
    await tx`select pg_advisory_xact_lock(2026121609)`;
    const [state] = await tx`select exists(select from information_schema.columns where table_schema='public' and table_name='invoices' and column_name='billing_branch') as prerequisite,
      to_regclass('public.alembic_version') as version_table,
      to_regclass('public.invoice_mail_history') as applied`;
    if (!state.prerequisite) throw Error();
    if (!state.applied) {
      stage = 'migration';
      await tx.unsafe(migration).simple();
      if (state.version_table) await tx`update public.alembic_version set version_num='0015_invoice_mail' where version_num='0014_odc_actuals'`;
    }
    stage = 'verification';
    await tx`select invoice_id,kind,recipient,confirmed_by,confirmed_at from public.invoice_mail_history limit 0`;
    const [privacy] = await tx`select relrowsecurity and not has_table_privilege('anon',oid,'SELECT')
      and not has_table_privilege('authenticated',oid,'SELECT') as protected from pg_class where oid='public.invoice_mail_history'::regclass`;
    if (!privacy.protected) throw Error();
    await tx`select billing_branch,service_site_id,service_start,service_end from public.invoices limit 0`;
  });
  console.log('Mail 0015 schema verified');
} catch (err) {
  console.error('Mail release stopped at', stage, /^[A-Z0-9_]+$/.test(err.code) ? err.code : '');
  process.exitCode = 1;
} finally {
  if (sql) await sql.end({timeout:3});
}
