"""MD-approved opening and invoice postings, serialized with existing journal commands."""
from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Annotated, Literal
from fastapi import APIRouter, Depends, HTTPException
from pydantic import Field
from sqlalchemy import text
from sqlalchemy.orm import Session
from app.core.business_time import business_date
from app.core.database import get_db
from app.models.md_accounting import LedgerAccount, JournalEntry, JournalLine, BankStatementLine, AccountingAudit
from app.schemas.md_accounting import Input
from app.services import md_accounting as books
from .md_accounting import require_md, audit, commit

router = APIRouter()
Amount = Annotated[Decimal, Field(ge=0, max_digits=14, decimal_places=2)]


class Opening(Input):
    version: int
    incorporation: date
    start: date
    bank: Amount
    cash: Amount
    debtors: Amount
    capital: Amount
    personal: Amount
    creditors: Amount
    retained: Decimal = Field(max_digits=14, decimal_places=2)
    reason: str = Field(min_length=10, max_length=900)


def post(db, user, setup, day, kind, title, lines, party='', reference=''):
    accounts = {a.code:a for a in db.query(LedgerAccount).filter_by(is_active=True)}
    entry = JournalEntry(entry_date=day, kind=kind, narration=title, party=party[:200],
                         reference=reference, created_by=user.id, status='DRAFT', version=1)
    db.add(entry)
    db.flush()
    for code, value in lines.items():
        if not value:
            continue
        if code not in accounts:
            raise HTTPException(422, f'Check ledger {code} in Advanced Accounting.')
        db.add(JournalLine(entry_id=entry.id, account_id=accounts[code].id,
                           debit=max(value,0),credit=max(-value,0)))
    db.flush()
    books.validate_post(db,entry,setup)
    entry.status='POSTED'
    entry.version=2
    entry.posted_by=user.id
    entry.posted_at=datetime.now(timezone.utc)
    db.flush()
    audit(db,user,'VOUCHER_POST',entry.id,books.entry_response(db,entry))
    return entry.id


@router.post('/opening/post')
def opening(data:Opening, db:Session=Depends(get_db), user=Depends(require_md)):
    setup=books.setup(db,True)
    if (setup.version!=data.version or setup.opening_confirmed or
            db.query(JournalEntry.id).first() or db.query(BankStatementLine.id).first()):
        raise HTTPException(409,'Existing records or setup changes. Review in Advanced Accounting.')
    if not data.incorporation<=data.start<=business_date():
        raise HTTPException(422,'Start books between incorporation and today.')
    bank=db.query(LedgerAccount).filter_by(code='1010',is_bank=True,is_active=True).first()
    if not bank or bank.bank_details.get('bank_name') not in (None,'','Axis Bank'):
        raise HTTPException(409,'Check current account 1010 in Advanced Accounting.')
    bank.bank_details={**bank.bank_details,'bank_name':'Axis Bank'}
    bank.version+=1
    if not db.query(LedgerAccount).filter_by(code='2510').first():
        db.add(LedgerAccount(code='2510',name='Director reimbursements payable',
            section='CURRENT_LIABILITY',group_name='Other current liabilities'))
    else:
        raise HTTPException(409,'Account 2510 already exists. Review opening in Advanced Accounting.')
    setup.books_start_date=data.start
    setup.financial_year_start_month=4
    lines={'1010':data.bank,'1000':data.cash,'1100':data.debtors,'3000':-data.capital,
           '2510':-data.personal,'2000':-data.creditors,'3100':-data.retained}
    if sum(lines.values())!=0:
        raise HTTPException(422,'Opening balances must match the reconciled trial balance.')
    if any(lines.values()):
        post(db,user,setup,data.start,'OPENING',data.reason,lines)
    setup.opening_reason=data.reason
    setup.opening_confirmed=True
    setup.version+=1
    audit(db,user,'GUIDED_OPENING',setup.id,data.model_dump(mode='json'))
    commit(db)
    return {'confirmed':True}


# The immutable voucher and its audit event form a pair. Exclude reversed
# vouchers from allocations. Only the aggregate amount leaves MD accounting.
LINKS = """
select a.reference, bool_or(a.action='INVOICE_SALE') as booked,
 sum(case when a.action='INVOICE_RECEIPT' then (a.details->>'settled')::numeric else 0 end) as applied
from md_accounting_audit a
where a.action in ('INVOICE_SALE','INVOICE_RECEIPT')
and not exists (select 1 from md_journal_entries j where j.reversal_of::text=a.details->>'voucher')
group by a.reference
"""


@router.get('/receivables')
def receivables(db:Session=Depends(get_db), user=Depends(require_md)):
    rows=db.execute(text(f"""
        select i.id,i.invoice_number,c.company_name,i.billing_branch,i.issue_date,i.due_date,
        i.subtotal,i.cgst,i.sgst,i.igst,i.total_amount,i.updated_at,i.clearance_status,
        l.booked,i.total_amount-coalesce(l.applied,0) as balance
        from invoices i join clients c on i.client_id=c.id
        left join ({LINKS}) l on l.reference=i.id::text
        where i.status in ('SENT','OVERDUE') and coalesce(i.clearance_status,'PENDING')!='PAID'
        order by i.due_date,i.id
    """)).mappings()
    return [{k:books.money(v) if isinstance(v,Decimal) else v for k,v in row.items()} for row in rows]


class Allocation(Input):
    updated_at: datetime
    action: Literal['sale','receipt']
    received: Amount = Decimal('0')
    tds: Amount = Decimal('0')
    bank_id: int | None = None
    day: date | None = None
    reference: str = Field(default='',max_length=150)


@router.post('/receivables/{invoice_id}/post')
def allocate(invoice_id:int, data:Allocation, db:Session=Depends(get_db), user=Depends(require_md)):
    setup=books.setup(db,True)
    row=db.execute(text("""
        select i.*,c.company_name from invoices i join clients c on i.client_id=c.id
        where i.id=:id and i.updated_at=:revision and i.status in ('SENT','OVERDUE')
        and coalesce(i.clearance_status,'PENDING') in ('PENDING','PARTIAL') for update of i
    """),{'id':invoice_id,'revision':data.updated_at}).mappings().first()
    if not row:
        raise HTTPException(409,'Invoice changed. Refresh before posting.')
    link=db.execute(text(f'select * from ({LINKS}) l where reference=:id'),{'id':str(invoice_id)}).first()
    title=f"{row.invoice_number} · {row.billing_branch or 'Unassigned'}"
    settled=data.received+data.tds
    if data.action=='sale':
        if link or row.clearance_status=='PARTIAL' or settled:
            raise HTTPException(409,'Review previous postings before recording revenue.')
        lines={'1100':row.total_amount,'4000':-row.subtotal,'2101':-row.cgst,
               '2102':-row.sgst,'2103':-row.igst}
        voucher=post(db,user,setup,row.issue_date,'JOURNAL',title,lines,row.company_name,row.invoice_number)
        clearance='PENDING'
    else:
        bank=db.query(LedgerAccount).filter_by(id=data.bank_id,is_active=True).first()
        if not link or not link.booked or not bank or not (bank.is_bank or bank.code=='1000'):
            raise HTTPException(409,'Post the sale and choose an active bank or cash account.')
        if not data.day or data.day<row.issue_date or data.received<=0 or not data.reference:
            raise HTTPException(422,'Check payment date, receipt amount and reference.')
        if link.applied+settled>row.total_amount:
            raise HTTPException(422,'Receipt plus TDS exceeds the outstanding amount.')
        lines={bank.code:data.received,'1300':data.tds,'1100':-settled}
        voucher=post(db,user,setup,data.day,'RECEIPT',title,lines,row.company_name,data.reference)
        clearance='PAID' if link.applied+settled==row.total_amount else 'PARTIAL'
    audit(db,user,'INVOICE_'+data.action.upper(),invoice_id,dict(voucher=voucher,
          settled=str(settled),tds=str(data.tds),branch=row.billing_branch,original_status=row.status))
    db.execute(text("""update invoices set clearance_status=:state,
        status=case when :state='PAID' then 'PAID' else status end, updated_at=clock_timestamp()
        where id=:id"""),{'state':clearance,'id':invoice_id})
    commit(db)
    return {'voucher':voucher,'clearance':clearance}


def undo_link(db,entry_id):
    events=db.query(AccountingAudit).filter(AccountingAudit.action.in_(['INVOICE_SALE','INVOICE_RECEIPT']))
    event=next((a for a in events if a.details.get('voucher')==entry_id),None)
    if not event:
        return
    link=db.execute(text(f'select * from ({LINKS}) l where reference=:id'),{'id':event.reference}).one()
    if event.action=='INVOICE_SALE' and link.applied:
        raise HTTPException(409,'Reverse linked receipts before reversing revenue.')
    remaining=link.applied-Decimal(event.details['settled'])
    db.execute(text("""update invoices set status=:status,clearance_status=:state,
        updated_at=clock_timestamp() where id=:id"""),{'id':int(event.reference),
        'status':event.details['original_status'],'state':'PARTIAL' if remaining else 'PENDING'})


@router.get('/tax-review')
def monthly_tax(month:date,db:Session=Depends(get_db),user=Depends(require_md)):
    start=month.replace(day=1)
    end=date(start.year+int(start.month==12),start.month%12+1,1)
    totals={code:Decimal(0) for code in ('1201','1202','1203','2101','2102','2103','1300','2200')}
    for code,line in db.query(LedgerAccount.code,JournalLine).join(
            JournalLine,LedgerAccount.id==JournalLine.account_id).join(
            JournalEntry,JournalEntry.id==JournalLine.entry_id).filter(
            JournalEntry.status=='POSTED',JournalEntry.kind!='OPENING',
            JournalEntry.entry_date>=start,JournalEntry.entry_date<end,
            LedgerAccount.code.in_(list(totals))):
        totals[code]+=(line.debit-line.credit)*(1 if code.startswith('1') else -1)
    return {key:books.money(v) for key,v in totals.items()}
