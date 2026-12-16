alter table public.client_contracts drop constraint if exists scheduled_service_dates;
alter table public.client_contracts add constraint scheduled_service_dates check (
  status = 'DRAFT' or coalesce(jsonb_typeof(profile::jsonb->'odc') = 'object', false)
  or (contract_start_date is not null and contract_end_date is not null)
);
create table if not exists public.odc_invoice_days (
  invoice_id bigint not null references public.invoices(id) on delete restrict,
  contract_id bigint references public.client_contracts(id) on delete restrict,
  service_day date not null,
  headcount integer not null check(headcount between 1 and 10000),
  rate numeric(12,2) not null check(rate>0),
  names jsonb not null default '[]'::jsonb check(jsonb_typeof(names)='array' and jsonb_array_length(names)<=headcount),
  primary key(invoice_id,service_day),
  unique(contract_id,service_day)
);
alter table public.odc_invoice_days enable row level security;
revoke all on public.odc_invoice_days from public, anon, authenticated;
