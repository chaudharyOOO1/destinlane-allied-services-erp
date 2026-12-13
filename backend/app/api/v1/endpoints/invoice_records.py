"""Operational sales register. Never infer an MD journal or bank movement."""
import base64
import hashlib
from datetime import date
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import Field, model_validator
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import require_accounts_or_admin
from app.api.permissions import has_permission
from app.core.business_time import business_date
from app.core.database import get_db
from .accounts_master import Command, InvoiceCreate, Money, invoice_values

router = APIRouter(prefix='/accounts/recorded-invoices')


class Sale(InvoiceCreate):
    status: Literal['SENT'] = 'SENT'
    clearance_status: Literal['PENDING'] = 'PENDING'
    treatment: Literal['GST','EXEMPT','NIL_RATED','NON_GST','REVERSE_CHARGE','OTHER']
    reason: str = Field(default='', max_length=500)
    confirmed_total: Money
    original: str = Field(default='', max_length=2800000)

    @model_validator(mode='after')
    def verify(self):
        if self.issue_date > business_date() or self.subtotal <= 0:
            raise ValueError('Enter an issued invoice with a positive value.')
        if self.treatment == 'GST':
            if not self.tax_rate:
                raise ValueError('Specify the applicable GST rate.')
        elif self.tax_rate or not self.reason:
            raise ValueError('Specify zero supplier tax and the legal basis.')
        if invoice_values(self)['total_amount'] != self.confirmed_total:
            raise ValueError('Invoice total does not match the calculated amount.')
        return self


class Receipt(Command):
    amount: Money = Field(gt=0)
    reference: str = Field(min_length=2, max_length=120)
    paid_on: date


def attachment(value):
    if not value:
        return None, None, None
    try:
        raw = base64.b64decode(value, validate=True)
    except ValueError:
        raise HTTPException(422, 'Unreadable upload.') from None
    for magic, mime in [(b'%PDF-', 'application/pdf'), (b'\xff\xd8\xff','image/jpeg'), (b'\x89PNG\r\n\x1a\n','image/png')]:
        if raw.startswith(magic) and len(raw) <= 2097152:
            return raw, mime, hashlib.sha256(raw).hexdigest()
    raise HTTPException(422, 'Choose a PDF, JPEG or PNG up to 2 MiB.')


def register(db, invoice_id=None):
    return db.execute(text("""select i.id,i.invoice_number,c.company_name,i.issue_date,i.due_date,
        i.subtotal,i.cgst,i.sgst,i.igst,i.total_amount,i.clearance_status,r.treatment,r.reason,r.mime,
        i.total_amount-coalesce((select sum(amount) from invoice_receipts where invoice_id=i.id),0) balance
        from invoice_records r join invoices i on i.id=r.invoice_id join clients c on c.id=i.client_id
        where (:all_rows or i.id=:id) order by i.issue_date desc,i.id desc"""),
        {'all_rows':invoice_id is None, 'id':invoice_id or 0}).mappings().all()


@router.get('')
def records(db: Session=Depends(get_db), user=Depends(require_accounts_or_admin)):
    return [dict(row) for row in register(db)]


@router.get('/{invoice_id}/original')
def download(invoice_id:int, db: Session=Depends(get_db), user=Depends(require_accounts_or_admin)):
    row = db.execute(text('select original,mime from invoice_records where invoice_id=:id'),{'id':invoice_id}).first()
    if not row or not row.original:
        raise HTTPException(404, 'No original on file.')
    return Response(bytes(row.original), media_type=row.mime, headers={
        'Content-Disposition':'attachment', 'X-Content-Type-Options':'nosniff', 'Cache-Control':'private, no-store'})


def finish(db, invoice_id):
    result = dict(register(db, invoice_id)[0])
    db.commit()
    return result


@router.post('')
def record(payload:Sale, db:Session=Depends(get_db), user=Depends(require_accounts_or_admin)):
    if not all(has_permission(db,user,key) for key in ['clients.view','finance.view']):
        raise HTTPException(403, 'Client and finance access required.')
    raw, mime, digest = attachment(payload.original)
    data = invoice_values(payload)
    data['invoice_number'] = data['invoice_number'].upper()
    if data['invoice_number'].startswith('AUTO-') or len(data['invoice_number']) > 100:
        raise HTTPException(422,'Use a valid external number. AUTO- is reserved for attendance invoices.')
    data['notes'] = f"{payload.treatment}: {payload.reason}" if payload.reason else payload.treatment
    db.execute(text('select pg_advisory_xact_lock(hashtext(:n))'),{'n':data['invoice_number']})
    if db.scalar(text('select 1 from invoices where upper(trim(invoice_number))=:invoice_number'),data):
        raise HTTPException(409,'This invoice number already exists.')
    if not db.scalar(text('select 1 from clients where id=:client_id and is_active'), data):
        raise HTTPException(422,'Choose an active client.')
    try:
        keys = ','.join(data)
        values = ','.join(':'+k for k in data)
        uid = db.scalar(text(f'insert into invoices ({keys}) values ({values}) returning id'),data)
        db.execute(text("""insert into invoice_records(invoice_id,treatment,reason,created_by,original,mime,digest)
            values(:id,:treatment,:reason,:actor,:raw,:mime,:digest)"""),
            dict(id=uid,treatment=payload.treatment,reason=payload.reason,actor=user.id,raw=raw,mime=mime,digest=digest))
        return finish(db, uid)
    except IntegrityError:
        db.rollback()
        raise HTTPException(409,'Check for a duplicate invoice or original.') from None


@router.patch('/{invoice_id}/receipts')
def receive(invoice_id:int, payload:Receipt, db:Session=Depends(get_db), user=Depends(require_accounts_or_admin)):
    if not has_permission(db,user,'finance.view'):
        raise HTTPException(403,'Finance access required.')
    db.execute(text('select id from invoices where id=:id for update'),{'id':invoice_id})
    rows = register(db,invoice_id)
    if not rows:
        raise HTTPException(404,'Recorded invoice not found.')
    row = rows[0]
    if not row.issue_date <= payload.paid_on <= business_date() or payload.amount > row.balance:
        raise HTTPException(422,'Check payment date and outstanding balance.')
    try:
        db.execute(text("""insert into invoice_receipts(invoice_id,amount,paid_on,reference,created_by)
            values(:id,:amount,:paid_on,:reference,:actor)"""),
            dict(id=invoice_id,actor=user.id,amount=payload.amount,paid_on=payload.paid_on,reference=payload.reference.upper()))
        state = 'PAID' if payload.amount==row.balance else 'PARTIAL'
        db.execute(text("""update invoices set clearance_status=:state,updated_at=now() where id=:id"""),
                   {'state':state,'id':invoice_id})
        return finish(db,invoice_id)
    except IntegrityError:
        db.rollback()
        raise HTTPException(409,'Payment reference already recorded.') from None
