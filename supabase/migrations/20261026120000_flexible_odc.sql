alter table public.clients alter column credit_terms_days drop not null,
  alter column credit_terms_days drop default;
alter table public.client_contracts alter column credit_terms_days drop not null,
  alter column credit_terms_days drop default,
  alter column contract_start_date drop not null,
  alter column contract_end_date drop not null;
alter table public.client_contracts drop constraint if exists scheduled_service_dates;
alter table public.client_contracts add constraint scheduled_service_dates check
  (status = 'DRAFT' or (contract_start_date is not null and contract_end_date is not null));
alter table public.invoices add column if not exists service_site_id integer,
  add column if not exists service_start date,
  add column if not exists service_end date;
create index if not exists invoice_service_period on public.invoices(service_site_id,service_start,service_end);

-- Keep legacy clients editable for correction. Enforce a branch on every new save.
alter table public.clients drop constraint if exists client_branch_required;
alter table public.clients add constraint client_branch_required
  check (nullif(btrim(branch),'') is not null) not valid;
alter table public.invoices add column if not exists billing_branch varchar(100);
create index if not exists invoices_acting_branch on public.invoices(billing_branch,clearance_status);
-- Recover only generated references with a matching site and client.
update public.invoices i set billing_branch=nullif(btrim(s.branch),'')
from public.sites s
where i.billing_branch is null and i.client_id=s.client_id
  and i.invoice_number ~ '^AUTO-[0-9]{6}-[0-9]+$'
  and split_part(i.invoice_number,'-',3)=s.id::text;
