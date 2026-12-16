"""Operational accounts writes. MD double-entry books use their own service."""
import hashlib
import json
from app.models.company import CompanySettings
from datetime import date, datetime, timedelta
from decimal import Decimal, ROUND_HALF_UP
from typing import Annotated, Literal
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from app.api.deps import require_accounts_or_admin
from app.core.business_time import business_date
from app.core.database import get_db
from app.models.commercial import ClientContract
from app.models.client import Client
from app.models.site import Site
from app.models.invoice import Invoice
from app.schemas.commercial import OdcWork

router = APIRouter()
Money = Annotated[Decimal, Field(ge=0, le=99999999, max_digits=10, decimal_places=2)]
InvoiceState = Literal['DRAFT','SENT','PAID','OVERDUE','CANCELLED']


class Command(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)


class InvoiceCreate(Command):
    service_site_id: int | None = Field(default=None, gt=0, le=2147483647)
    client_id: int = Field(gt=0, le=2147483647)
    invoice_number: str = Field(min_length=1, max_length=100)
    billing_month: str = Field(pattern=r'^\d{4}-(0[1-9]|1[0-2])$')
    issue_date: date = Field(default_factory=business_date)
    due_date: date
    subtotal: Money
    tax_rate: Decimal = Field(default=Decimal('18'), ge=0, le=Decimal('99.99'), max_digits=4, decimal_places=2)
    tax_mode: Literal['INTRA','INTER'] = 'INTRA'
    status: InvoiceState = 'DRAFT'
    clearance_status: Literal['PENDING','PARTIAL','PAID'] = 'PENDING'
    notes: str | None = Field(default=None, max_length=5000)

    @model_validator(mode='after')
    def dates(self):
        if self.due_date < self.issue_date: raise ValueError('Due date cannot precede issue date')
        return self


class InvoicePatch(Command):
    status: InvoiceState | None = None
    clearance_status: Literal['PENDING','PARTIAL','PAID'] | None = None
    due_date: date | None = None
    billing_month: str | None = Field(default=None, pattern=r'^\d{4}-(0[1-9]|1[0-2])$')
    notes: str | None = Field(default=None, max_length=5000)

    @field_validator('status','clearance_status','due_date','billing_month')
    @classmethod
    def not_null(cls,value):
        if value is None: raise ValueError('This field cannot be null')
        return value


class ExpenseCreate(Command):
    category: str = Field(min_length=1, max_length=100)
    amount: Money
    expense_date: date = Field(default_factory=business_date)
    branch: str | None = Field(default=None, max_length=150)
    client_id: int | None = Field(default=None, gt=0, le=2147483647)
    description: str | None = Field(default=None, max_length=5000)


class BookkeepingCreate(Command):
    account_type: str = Field(min_length=1, max_length=100)
    entry_date: date = Field(default_factory=business_date)
    reference_type: str | None = Field(default=None, max_length=100)
    reference_id: str | None = Field(default=None, max_length=200)
    debit: Money = Decimal('0')
    credit: Money = Decimal('0')
    description: str | None = Field(default=None, max_length=5000)

    @model_validator(mode='after')
    def one_side(self):
        if (self.debit > 0) == (self.credit > 0): raise ValueError('Enter one positive debit or credit per ledger line')
        return self


def save(db, query, data):
    try:
        row = db.execute(text(query), data).mappings().first()
        if not row: raise HTTPException(404,'Record not found')
        result = dict(row)
        db.commit()
        return result
    except IntegrityError:
        db.rollback()
        raise HTTPException(409,'Check for a duplicate reference or unavailable linked record') from None


def insert(db, table, data):
    # Only server-defined table names and Pydantic field names reach this helper.
    columns = ', '.join(data)
    values = ', '.join(f':{key}' for key in data)
    return save(db, f'insert into {table} ({columns}) values ({values}) returning *', data)


@router.post('/accounts/invoices')
def create_invoice(payload:InvoiceCreate, db:Session=Depends(get_db), current_user=Depends(require_accounts_or_admin)):
    if payload.invoice_number.upper().startswith(('ODC-', 'AUTO-')):
        raise HTTPException(422, 'Use a manual invoice reference.')
    data = payload.model_dump(exclude={'tax_mode'})
    branch = db.execute(text('select branch from clients where id=:id'), {'id':payload.client_id}).scalar()
    if not branch:
        raise HTTPException(422, 'Assign the client to a branch before invoicing.')
    if payload.service_site_id is not None:
        site = db.execute(text('select branch from sites where id=:site and client_id=:client'),
                          {'site':payload.service_site_id, 'client':payload.client_id}).mappings().first()
        if not site:
            raise HTTPException(422, 'Select a site belonging to this client.')
        branch = site['branch'] or branch
    elif db.execute(text("select 1 from sites where client_id=:client and nullif(branch,'')<>:branch limit 1"),
                    {'client':payload.client_id, 'branch':branch}).scalar():
        raise HTTPException(422, 'Select the work site for this multi-branch client.')
    data['billing_branch'] = branch
    return save_invoice(db, payload, data)


def save_invoice(db, payload, data, days=None, contract_id=None):
    tax = (payload.subtotal * payload.tax_rate / 100).quantize(Decimal('.01'), rounding=ROUND_HALF_UP)
    cgst = (tax/2).quantize(Decimal('.01'), rounding=ROUND_HALF_UP) if payload.tax_mode=='INTRA' else Decimal(0)
    data.update(cgst=cgst, sgst=tax-cgst if payload.tax_mode=='INTRA' else Decimal(0),
                igst=tax if payload.tax_mode=='INTER' else Decimal(0), tax_amount=tax, total_amount=payload.subtotal+tax)
    if days is None:
        return insert(db,'invoices',data)
    # The draft and its private deployment breakdown must commit together.
    columns = ', '.join(data)
    binds = ', '.join(':'+key for key in data)
    try:
        row = dict(db.execute(text(f'insert into invoices ({columns}) values ({binds}) returning *'), data).mappings().one())
        db.execute(text('''insert into odc_invoice_days(invoice_id,contract_id,service_day,headcount,rate,names)
                        values (:id,:contract,:day,:count,:rate,cast(:names as jsonb))'''),
                   [dict(id=row['id'],contract=contract_id,day=d.day,count=d.headcount,rate=d.rate,
                         names=json.dumps(d.names)) for d in days])
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409,'This invoice or a selected contract date has already been billed.') from None
    row['odc_days'] = [d.model_dump(mode='json',exclude={'names'}) for d in days]
    return row


@router.get('/billing/odc/{invoice_id}/summary')
def deployment_summary(invoice_id:int, db:Session=Depends(get_db), current_user=Depends(require_accounts_or_admin)):
    rows = db.execute(text('''select service_day as day,headcount,names from odc_invoice_days
                             where invoice_id=:id order by service_day'''),{'id':invoice_id}).mappings().all()
    if not rows:
        raise HTTPException(404,'No deployment summary for this invoice.')
    return [dict(r) for r in rows]


@router.patch('/accounts/invoices/{invoice_id}')
def update_invoice(invoice_id:int, payload:InvoicePatch, db:Session=Depends(get_db), current_user=Depends(require_accounts_or_admin)):
    from .company_money import LINKS
    db.execute(text("select id from invoices where id=:id for update"),{"id":invoice_id})
    if db.execute(text(f"select 1 from ({LINKS}) l where reference=:ref"),{"ref":str(invoice_id)}).first():
        raise HTTPException(409,"Manage linked invoices in Company Money.")
    data = payload.model_dump(exclude_unset=True)
    if not data: raise HTTPException(400,'No editable fields supplied')
    sets = ', '.join(f'{key}=:{key}' for key in data)
    return save(db, f'update invoices set {sets},updated_at=now() where id=:id returning *', {**data,'id':invoice_id})


@router.post('/accounts/expenses')
def create_expense(payload:ExpenseCreate, db:Session=Depends(get_db), current_user=Depends(require_accounts_or_admin)):
    return insert(db,'expenses',payload.model_dump())


@router.post('/accounts/bookkeeping')
def create_bookkeeping_entry(payload:BookkeepingCreate, db:Session=Depends(get_db), current_user=Depends(require_accounts_or_admin)):
    return insert(db,'bookkeeping_ledger',payload.model_dump())


class DirectDraft(Command):
    client_id: int = Field(gt=0, le=2147483647)
    odc_id: int | None = Field(default=None, gt=0, le=2147483647)
    version: int | None = Field(default=None, gt=0)
    site_id: int | None = Field(default=None, gt=0, le=2147483647)
    invoice_number: str = Field(default='', max_length=100)
    service_date: date | None = None
    description: str = Field(default='', max_length=2000)
    quantity: int = Field(default=1, ge=1, le=10000, strict=True)
    rate: Money | None = None
    gst: Literal['INTRA','INTER','NONE']
    include_names: bool = False
    branch: str = Field(min_length=1, max_length=100)


@router.get('/billing/direct-options')
def direct_options(db:Session=Depends(get_db), current_user=Depends(require_accounts_or_admin)):
    # Return only billing fields. Worker names stay in the contract until explicitly included.
    jobs = []
    for job in db.query(ClientContract).filter(ClientContract.status.in_(['ACTIVE','RENEWED'])).all():
        work = (job.profile or {}).get('odc')
        if work:
            jobs.append({'id':job.id, 'client_id':job.client_id, 'version':job.version,
                         'reference':job.contract_number, 'date':job.contract_start_date, 'end':job.contract_end_date,
                         'scope':job.profile.get('scope_of_work','')[:500],
                         'branch':work['branch'], 'quantity':work.get('headcount'), 'rate':work.get('rate'),
                         'credit_terms_days':job.credit_terms_days})
    billed = {num for num, in db.query(Invoice.invoice_number).filter(Invoice.invoice_number.like('ODC-%'))}
    return {'jobs':[j for j in jobs if f"ODC-{j['id']}" not in billed],
            'sites':[{'id':s.id,'name':s.site_name,'client_id':s.client_id,'branch':s.branch}
                     for s in db.query(Site).filter_by(is_active=True)]}


@router.post('/billing/direct', status_code=201)
def direct_invoice(payload:DirectDraft, db:Session=Depends(get_db), current_user=Depends(require_accounts_or_admin)):
    client = db.get(Client, payload.client_id)
    if not client or not client.is_active or not client.branch:
        raise HTTPException(422, 'Select an active client with a branch.')
    issued = business_date()
    days = client.credit_terms_days
    rate = payload.rate
    if payload.odc_id:
        job = db.query(ClientContract).filter_by(id=payload.odc_id,client_id=client.id).with_for_update().first()
        if not job or not (job.profile or {}).get('odc') or job.status not in ('ACTIVE','RENEWED'):
            raise HTTPException(422, 'Select an active ODC job for this client.')
        if payload.version != job.version:
            raise HTTPException(409, 'Job changed. Reopen the form to review the current details.')
        work = OdcWork.model_validate(job.profile['odc'])
        if not work.headcount or not job.contract_start_date or db.execute(
                text('select 1 from odc_invoice_days where contract_id=:id limit 1'),{'id':job.id}).scalar():
            raise HTTPException(409, 'Use the daily ODC form to enter actual numbers.')
        branch, quantity, day = work.branch, work.headcount, job.contract_start_date
        rate = work.rate or rate
        days = job.credit_terms_days if job.credit_terms_days is not None else days
        number = f'ODC-{job.id}'
        if db.query(Invoice.id).filter_by(invoice_number=number).first():
            raise HTTPException(409, 'This ODC job has already been invoiced.')
        description = f"ODC · {job.contract_number} · {job.profile.get('scope_of_work','')}".rstrip(' ·')
        if payload.include_names:
            description += '\nPersonnel: ' + ', '.join(work.names)
    else:
        day, quantity, description = payload.service_date, payload.quantity, payload.description
        number = payload.invoice_number
        if not day or not description or not number or number.upper().startswith(('AUTO-','ODC-')):
            raise HTTPException(422, 'Enter a manual reference, service date and work description.')
        branch = client.branch
        if payload.site_id:
            site = db.query(Site).filter_by(id=payload.site_id,client_id=client.id,is_active=True).first()
            if not site:
                raise HTTPException(422, 'Choose a site belonging to the selected client.')
            branch = site.branch or branch
            description = site.site_name + ' · ' + description
            if site.contract_id:
                contract = db.get(ClientContract,site.contract_id)
                if (contract and contract.client_id==client.id and contract.status!='DRAFT'
                        and contract.contract_start_date<=day<=contract.contract_end_date
                        and contract.credit_terms_days is not None):
                    days = contract.credit_terms_days
    if branch != payload.branch:
        raise HTTPException(409, 'Acting branch changed. Check the client, site or ODC job.')
    if not rate or rate * quantity > 99999999:
        raise HTTPException(422, 'Enter a positive rate within the invoice limit.')
    due = issued + timedelta(days=days) if days is not None else max(issued,day)
    data = dict(client_id=client.id, billing_branch=branch, invoice_number=number, issue_date=issued,
                due_date=due, billing_month=day.strftime('%Y-%m'), service_start=day, service_end=day,
                service_site_id=None if payload.odc_id else payload.site_id,
                notes=f'{description}\n{quantity} × INR {rate:.2f}', status='DRAFT', clearance_status='PENDING')
    invoice = InvoiceCreate(client_id=client.id, invoice_number=number, billing_month=data['billing_month'],
                            issue_date=issued, due_date=due, subtotal=rate*quantity,
                            tax_rate=0 if payload.gst=='NONE' else 18,
                            tax_mode='INTER' if payload.gst=='INTER' else 'INTRA')
    data.update(subtotal=invoice.subtotal, tax_rate=invoice.tax_rate)
    return save_invoice(db, invoice, data)


class OdcDay(Command):
    names: list[str] = Field(default_factory=list, max_length=10000)

    @model_validator(mode='after')
    def validate_names(self):
        if len(self.names)>self.headcount or any(not n or len(n)>120 or not n.isprintable() for n in self.names):
            raise ValueError('Enter at most one name per person, up to 120 characters each.')
        return self

    day: date
    headcount: int = Field(strict=True, ge=1, le=10000)
    rate: Money = Field(gt=0)


class DailyOdcDraft(Command):
    contract_id: int | None = Field(default=None,gt=0,le=2147483647)
    version: int | None = Field(default=None,gt=0)
    client_id: int = Field(gt=0, le=2147483647)
    branch: str = Field(min_length=1, max_length=100)
    days: list[OdcDay] = Field(min_length=1, max_length=366)
    gst: Literal['NONE','INTRA','INTER']
    description: str = Field(default='', max_length=500)

    @model_validator(mode='after')
    def unique_days(self):
        if len({row.day for row in self.days}) != len(self.days):
            raise ValueError('Use one headcount per service date.')
        return self


@router.post('/billing/odc', status_code=201)
def daily_odc_invoice(payload: DailyOdcDraft, db: Session = Depends(get_db),
                      current_user=Depends(require_accounts_or_admin)):
    client = db.get(Client, payload.client_id)
    if not client or not client.is_active or not client.branch:
        raise HTTPException(422, 'Select an active client with a branch.')
    company = db.get(CompanySettings, 1)
    if not company or not any(b['code'] == payload.branch and b.get('is_active', True)
                              for b in company.profile.get('branches', [])):
        raise HTTPException(422, 'Select an active acting branch.')
    days = sorted(payload.days, key=lambda row: row.day)
    start, end = days[0].day, days[-1].day
    terms = client.credit_terms_days
    if payload.contract_id:
        job = db.query(ClientContract).filter_by(id=payload.contract_id,client_id=client.id).with_for_update().first()
        if not job or job.status not in ('ACTIVE','RENEWED') or not (job.profile or {}).get('odc'):
            raise HTTPException(422,'Select an active ODC rate for this client.')
        work = OdcWork.model_validate(job.profile['odc'])
        if job.version != payload.version or work.branch != payload.branch:
            raise HTTPException(409,'Contract changed. Reload the rate before billing.')
        if db.query(Invoice.id).filter_by(invoice_number=f'ODC-{job.id}').first():
            raise HTTPException(409,'This legacy job has already been billed.')
        if work.rate and any(r.rate != work.rate for r in days):
            raise HTTPException(422,'Use the saved per-person rate for this contract.')
        if job.credit_terms_days is not None:
            terms = job.credit_terms_days
    subtotal = sum(row.headcount * row.rate for row in days)
    if subtotal > 99999999:
        raise HTTPException(422, 'The combined subtotal exceeds the invoice limit.')

    # A retry (including a reordered list) must hit the same unique invoice number.
    key = [client.id, payload.branch, payload.description.casefold(),
           [(r.day.isoformat(), r.headcount, f'{r.rate:.2f}') for r in days]]
    if payload.contract_id:
        key.append(payload.contract_id)
    digest = hashlib.sha256(json.dumps(key).encode()).hexdigest()[:16].upper()
    number = f'ODC-{start:%Y%m%d}-{digest}'
    issued = business_date()
    due = issued + timedelta(days=terms) if terms is not None else max(issued, end)
    invoice = InvoiceCreate(client_id=client.id, invoice_number=number, billing_month=start.strftime('%Y-%m'),
                            issue_date=issued, due_date=due, subtotal=subtotal,
                            tax_rate=0 if payload.gst=='NONE' else 18,
                            tax_mode='INTER' if payload.gst=='INTER' else 'INTRA')
    lines = [payload.description or 'ODC services']
    lines.extend(f'{r.day:%d %b %Y} · {r.headcount} × INR {r.rate:.2f} = INR {r.headcount*r.rate:.2f}'
                 for r in days)
    lines.append(f'Total person-days: {sum(r.headcount for r in days)}')
    data = invoice.model_dump(exclude={'tax_mode'})
    data.update(billing_branch=payload.branch, service_start=start, service_end=end, notes='\n'.join(lines))
    return save_invoice(db, invoice, data, days, payload.contract_id)


@router.get('/billing/issuer')
def invoice_issuer(db: Session = Depends(get_db), current_user=Depends(require_accounts_or_admin)):
    company = db.get(CompanySettings, 1)
    profile = company.profile if company else {}
    return {field:profile.get(field,'') for field in ('cin','pan')}


class IssueInvoice(Command):
    updated_at: datetime


@router.patch('/billing/invoices/{invoice_id}/issue')
def issue_invoice(invoice_id: int, payload: IssueInvoice, db: Session = Depends(get_db),
                  current_user=Depends(require_accounts_or_admin)):
    """Finalize the reviewed draft locally. SENT is the ERP's issued status."""
    row = db.execute(text("""
        update invoices set status='SENT', updated_at=clock_timestamp()
        where id=:id and status='DRAFT' and updated_at=:revision
          and coalesce(clearance_status,'PENDING')='PENDING'
        returning id, invoice_number, status, clearance_status, issue_date, due_date, updated_at
    """), {'id':invoice_id, 'revision':payload.updated_at}).mappings().first()
    if not row:
        raise HTTPException(409, 'This draft changed or is no longer pending. Refresh and review its current status.')
    result = dict(row)
    db.commit()
    return result


class MailConfirmation(IssueInvoice):
    kind: Literal['invoice','reminder']
    recipient: str = Field(max_length=254, pattern=r'^[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$')


@router.patch('/billing/invoices/{invoice_id}/confirm-mail')
def confirm_invoice_mail(invoice_id: int, payload: MailConfirmation, db: Session = Depends(get_db),
                         current_user=Depends(require_accounts_or_admin)):
    """Record the operator's confirmation only. Never dispatch mail on retry."""
    row = db.execute(text("""
        update invoices set updated_at=clock_timestamp()
        where id=:id and updated_at=:revision and status in ('SENT','OVERDUE')
          and coalesce(clearance_status,'PENDING') in ('PENDING','PARTIAL')
        returning updated_at
    """), {'id':invoice_id,'revision':payload.updated_at}).first()
    if not row:
        raise HTTPException(409,'Refresh invoices and check the current payment and send history.')
    sent = db.execute(text('select 1 from invoice_mail_history where invoice_id=:id limit 1'),
                      {'id':invoice_id}).first()
    if bool(sent) != (payload.kind=='reminder'):
        raise HTTPException(409,'Confirm the original invoice once before recording reminders.')
    event = db.execute(text("""
        insert into invoice_mail_history(invoice_id,kind,recipient,confirmed_by)
        values(:id,:kind,:recipient,:actor) returning kind,recipient,confirmed_at
    """), {'id':invoice_id,'kind':payload.kind,'recipient':payload.recipient,
           'actor':current_user.id}).mappings().one()
    result = {'updated_at':row.updated_at,'event':dict(event)}
    db.commit()
    return result
