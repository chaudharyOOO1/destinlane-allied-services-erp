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
  const migration = readFileSync(new URL('../../supabase/migrations/20261026120000_flexible_odc.sql', import.meta.url), 'utf8');
  if (createHash('sha256').update(migration).digest('hex') !== '8b616d3d60bccdb45e77d9178e58e24b4db6131f131d4ee7e8ad159e284ae1f5') throw Error();
  stage = 'connection';
  sql = postgres({ host:url.hostname, port:Number(url.port || 5432), database:url.pathname.slice(1),
    username:decodeURIComponent(url.username), password:decodeURIComponent(url.password),
    max:1, ssl:local ? false : 'require', prepare:false, connect_timeout:15, onnotice:()=>{} });
  await sql.begin(async tx => {
    stage = 'schema check';
    await tx`set local lock_timeout='5s'`;
    await tx`set local statement_timeout='30s'`;
    await tx`select pg_advisory_xact_lock(2026102612)`;
    const [state] = await tx`select to_regclass('public.staff_monthly_pay') as prerequisite,
      to_regclass('public.alembic_version') as version_table,
      exists(select from information_schema.columns where table_schema='public' and table_name='invoices' and column_name='billing_branch') as applied`;
    if (!state.prerequisite) throw Error();
    if (!state.applied) {
      stage = 'snapshot';
      await tx`create schema erp_odc_backup_0013`;
      await tx`revoke all on schema erp_odc_backup_0013 from public, anon, authenticated`;
      for (const table of ['clients','client_contracts','sites','invoices']) {
        await tx`create table erp_odc_backup_0013.${tx(table)} as table public.${tx(table)}`;
      }
      await tx`revoke all on all tables in schema erp_odc_backup_0013 from public, anon, authenticated`;
      stage = 'migration';
      await tx.unsafe(migration).simple();
      if (state.version_table) await tx`update public.alembic_version set version_num='0013_flexible_odc' where version_num='0012_staff_monthly_pay'`;
    }
    stage = 'verification';
    await tx`select billing_branch,service_site_id,service_start,service_end from public.invoices limit 0`;
    const [checks] = await tx`select count(*) as n from information_schema.columns where table_schema='public' and is_nullable='YES' and
      ((table_name='clients' and column_name='credit_terms_days') or (table_name='client_contracts' and column_name in ('credit_terms_days','contract_start_date','contract_end_date')))`;
    if (Number(checks.n) !== 4) throw Error();
  });
  console.log('ODC 0013 schema verified');
} catch (err) {
  console.error('ODC release stopped at', stage, /^[A-Z0-9_]+$/.test(err.code) ? err.code : '');
  process.exitCode = 1;
} finally {
  if (sql) await sql.end({timeout:3});
}
