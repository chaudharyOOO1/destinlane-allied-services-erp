create table if not exists public.invoice_records (
 invoice_id integer primary key references public.invoices(id),
 treatment text not null, reason text, created_by integer not null references public.users(id),
 original bytea, mime text, digest text unique, created_at timestamptz not null default now()
);
create table if not exists public.invoice_receipts (
 id bigint generated always as identity primary key,
 invoice_id integer not null references public.invoice_records(invoice_id),
 reference text not null, amount numeric(12,2) not null check(amount>0),
 paid_on date not null, created_by integer not null references public.users(id),
 created_at timestamptz not null default now(), unique(invoice_id,reference)
);
alter table public.invoice_records enable row level security;
alter table public.invoice_receipts enable row level security;
revoke all on public.invoice_records,public.invoice_receipts from anon,authenticated;
create table if not exists public.reminder_rules (
 category text primary key, recipients integer[] not null, enabled boolean not null,
 interval_days integer not null check(interval_days between 1 and 30),
 revision integer not null default 1, updated_by integer not null references public.users(id)
);
create table if not exists public.reminder_attempts (
 category text not null, recipient integer not null references public.users(id),
 business_day date not null, attempt integer not null check(attempt between 1 and 3),
 state text not null, created_at timestamptz not null default now(),
 primary key(category,recipient,business_day,attempt)
);
alter table public.reminder_rules enable row level security;
alter table public.reminder_attempts enable row level security;
revoke all on public.reminder_rules,public.reminder_attempts from anon,authenticated;
