create table if not exists public.invoice_mail_history (
 id bigint generated always as identity primary key,
 invoice_id integer not null references public.invoices(id),
 kind text not null check(kind in ('invoice','reminder')),
 recipient varchar(254) not null,
 confirmed_by integer not null,
 confirmed_at timestamptz not null default clock_timestamp()
);
create unique index if not exists invoice_first_send on public.invoice_mail_history(invoice_id) where kind='invoice';
create index if not exists invoice_mail_order on public.invoice_mail_history(invoice_id,id);
alter table public.invoice_mail_history enable row level security;
revoke all on public.invoice_mail_history from public,anon,authenticated;
