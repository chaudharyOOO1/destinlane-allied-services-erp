"""Manual GST calendar. A portal reference is recorded, never inferred."""
from datetime import date, datetime
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import Field, model_validator
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.api.deps import require_payroll
from app.core.business_time import business_date
from app.core.database import get_db
from .accounts_master import Command

router = APIRouter(prefix='/compliance/gst')


class Filing(Command):
    form: Literal['GSTR-1','GSTR-1A','GSTR-3B','GSTR-2B']
    frequency: Literal['MONTHLY','QUARTERLY']
    month: str = Field(pattern=r'^20[0-9]{2}-(0[1-9]|1[0-2])$')
    due_date: date
    status: Literal['PENDING','UNVERIFIED','FILED','AVAILABLE','RECONCILED'] = 'PENDING'
    reference_number: str = Field(default='',max_length=100)
    filed_date: date | None = None
    version: datetime | None = None

    @model_validator(mode='after')
    def validate_status(self):
        if self.frequency=='QUARTERLY' and int(self.month[-2:])%3:
            raise ValueError('Select the final month of the quarter.')
        if self.form=='GSTR-2B' and self.status=='FILED':
            raise ValueError('GSTR-2B is a statement.')
        if self.form!='GSTR-2B' and self.status in {'AVAILABLE','RECONCILED'}:
            raise ValueError('Statement status only applies to GSTR-2B.')
        if self.status in {'FILED','RECONCILED'}:
            if not self.filed_date or self.filed_date>business_date() or not self.reference_number:
                raise ValueError('Enter a confirmation reference and actual completion date.')
            if self.status=='FILED' and not (len(self.reference_number)==15 and
                    self.reference_number.isascii() and self.reference_number.isalnum()):
                raise ValueError('Enter the 15-character ARN from the acknowledgement.')
        elif self.filed_date:
            raise ValueError('Clear completion date for an open return.')
        return self


def write(db, payload, uid=None):
    data = dict(form=payload.form, period=f'{payload.frequency} {payload.month}',
                due=payload.due_date, status='COMPLETED' if payload.status=='RECONCILED' else payload.status,
                ref=payload.reference_number, filed=payload.filed_date)
    db.execute(text('select pg_advisory_xact_lock(hashtext(:key))'),{'key':data['form']+data['period']})
    existing = db.execute(text("""select id,updated_at,status from corporate_compliances
        where compliance_type=:form and period=:period for update"""),data).first()
    if uid:
        if not existing or existing.id!=uid or existing.updated_at!=payload.version:
            raise HTTPException(409,'This record changed. Refresh and retry.')
        if existing.status in ('FILED','COMPLETED'):
            raise HTTPException(409,'Confirmed records are locked.')
        sql = """update corporate_compliances set due_date=:due,status=:status,reference_number=:ref,
                 filed_date=:filed,updated_at=now() where id=:id returning *"""
        data['id']=uid
    else:
        if existing:
            raise HTTPException(409,'This form and period already exist.')
        sql = """insert into corporate_compliances(compliance_type,period,due_date,status,reference_number,filed_date)
                 values(:form,:period,:due,:status,:ref,:filed) returning *"""
    result = dict(db.execute(text(sql),data).mappings().one())
    db.commit()
    return result


@router.post('')
def create(payload:Filing, db:Session=Depends(get_db), user=Depends(require_payroll)):
    return write(db,payload)


@router.patch('/{uid}')
def update(uid:UUID,payload:Filing, db:Session=Depends(get_db), user=Depends(require_payroll)):
    return write(db,payload,uid)
