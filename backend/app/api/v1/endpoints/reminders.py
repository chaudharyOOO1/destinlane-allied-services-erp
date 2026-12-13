"""Daily IST digests. Ambiguous SMTP outcomes require manual review."""
from datetime import timedelta
import os
import secrets
import smtplib
import ssl
from email.message import EmailMessage
from typing import Literal

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import Field
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.api.permissions import has_permission
from app.core.business_time import business_date
from app.core.database import get_db
from app.models.user import User
from .accounts_master import Command
from .md_accounting import require_md

router = APIRouter()
CATEGORIES = {'GST':'compliance.view','Compliance':'compliance.view','Invoices':'billing.view'}
TEMPLATE = ('Dear colleague,\n\nYou have {count} pending items in {category} requiring attention. '
            'Please sign in to DestinLane ERP to review the deadlines and update completed items.\n\n'
            'Regards,\nDestinLane Allied Services Pvt. Ltd.')


class Rule(Command):
    category: Literal['GST','Compliance','Invoices']
    recipients: set[int] = Field(max_length=50)
    enabled: bool
    interval_days: int = Field(ge=1,le=30)
    revision: int = Field(ge=0)


def authorized(db, category):
    accounts = db.query(User).filter_by(is_active=True,must_change_password=False).filter(
        text("not exists(select 1 from internal_staff s where s.user_id=users.id and s.status<>'ACTIVE')")).all()
    return {u.id:u for u in accounts if has_permission(db,u,CATEGORIES[category])}


@router.get('/compliance/reminders')
def settings(db:Session=Depends(get_db), md=Depends(require_md)):
    return dict(choices={k:[dict(id=u.id,name=u.full_name,email=u.email) for u in authorized(db,k).values()]
                         for k in CATEGORIES},
                rules=[dict(r) for r in db.execute(text('select * from reminder_rules')).mappings()],
                history=[dict(r) for r in db.execute(text('select * from reminder_attempts order by created_at desc limit 50')).mappings()],
                template=TEMPLATE)


@router.put('/compliance/reminders')
def configure(payload:Rule,db:Session=Depends(get_db),md=Depends(require_md)):
    if (payload.enabled and not payload.recipients) or payload.recipients-authorized(db,payload.category).keys():
        raise HTTPException(422,'Select authorized recipients.')
    data=dict(payload.model_dump(mode='json'),actor=md.id)
    db.execute(text('select pg_advisory_xact_lock(hashtext(:category))'),data)
    version=db.scalar(text('select revision from reminder_rules where category=:category'),data)
    if (version or 0)!=payload.revision:
        raise HTTPException(409,'Settings changed. Reload before saving.')
    row=db.execute(text("""insert into reminder_rules(category,recipients,enabled,interval_days,updated_by)
        values(:category,:recipients,:enabled,:interval_days,:actor)
        on conflict(category) do update set recipients=:recipients,enabled=:enabled,interval_days=:interval_days,
        updated_by=:actor,revision=reminder_rules.revision+1 returning *"""),data).mappings().one()
    result=dict(row)
    db.commit()
    return result


def scheduled(days,interval):
    return days in (7,3,1,0) or (days<0 and (-days-1)%interval==0)


def send(address,category,count):
    message=EmailMessage()
    message['From']=os.environ['ERP_SMTP_FROM']
    message['To']=address
    message['Subject']=f'DestinLane ERP | {category} reminder'
    message.set_content(TEMPLATE.format(count=count,category=category))
    with smtplib.SMTP_SSL(os.environ['ERP_SMTP_HOST'],465,timeout=10,context=ssl.create_default_context()) as smtp:
        smtp.login(os.environ['ERP_SMTP_USER'],os.environ['ERP_SMTP_PASSWORD'])
        smtp.send_message(message)


def dispatch(db,today,deliver):
    rules=db.execute(text('select * from reminder_rules where enabled')).mappings().all()
    for rule in rules:
        category=rule['category']
        if category=='Invoices':
            dates=db.scalars(text("""select due_date from invoices where status in ('SENT','OVERDUE')
                and clearance_status<>'PAID' and due_date<=:cutoff"""),{'cutoff':today+timedelta(days=7)})
        else:
            dates=db.scalars(text("""select due_date from corporate_compliances where due_date is not null
                and upper(status) not in ('FILED','COMPLETED','COMPLIANT')
                and (upper(compliance_type) like 'GSTR%')=:gst"""),{'gst':category=='GST'})
        count=sum(scheduled((due-today).days,rule['interval_days']) for due in dates)
        if not count:
            continue
        for uid in rule['recipients']:
            account=authorized(db,category).get(uid)
            if not account:
                continue
            address=account.email
            key={'category':category,'uid':uid,'day':today}
            prior=db.execute(text("""select state,attempt from reminder_attempts where category=:category
                and recipient=:uid and business_day=:day order by attempt desc limit 1"""),key).first()
            if prior and (prior.state!='FAILED' or prior.attempt>=3):
                continue
            key['n']=prior.attempt+1 if prior else 1
            claimed=db.scalar(text("""insert into reminder_attempts(category,recipient,business_day,attempt,state)
                values(:category,:uid,:day,:n,'SENDING') on conflict do nothing returning attempt"""),key)
            db.commit()
            if not claimed:
                continue
            try:
                deliver(address,category,count)
                state='ACCEPTED'
            except (smtplib.SMTPRecipientsRefused,smtplib.SMTPResponseException):
                state='FAILED'
            except (OSError,smtplib.SMTPException,ValueError):
                state='UNKNOWN'
            db.execute(text("""update reminder_attempts set state=:state where category=:category
                and recipient=:uid and business_day=:day and attempt=:n"""),dict(key,state=state))
            db.commit()


@router.get('/scheduled-reminders')
def scheduled_reminders(authorization:str=Header(default=''),db:Session=Depends(get_db)):
    token=os.getenv('CRON_SECRET','')
    if len(token)<32 or not secrets.compare_digest(authorization.encode(),('Bearer '+token).encode()):
        raise HTTPException(403,'Scheduler only.')
    if os.getenv('ERP_EMAIL_ENABLED')!='true':
        return {'enabled':False}
    if not all(os.getenv('ERP_SMTP_'+k) for k in ('FROM','USER','PASSWORD','HOST')):
        raise HTTPException(503,'Sender is not configured.')
    dispatch(db,business_date(),send)
    return {'enabled':True}
