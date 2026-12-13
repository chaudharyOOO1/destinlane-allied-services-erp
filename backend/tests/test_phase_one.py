from base64 import b64encode
from test_dashboard import postgres_workflow, login


def test_sale(postgres_workflow):
    http, _, _, today, _, _, _, client_id, *_ = postgres_workflow
    h = login(http)
    url = '/api/v1/erp/accounts/recorded-invoices'
    data = dict(client_id=client_id, invoice_number='TEST01',billing_month=str(today)[:7],
                issue_date=str(today),due_date=str(today),subtotal='100',confirmed_total='118',
                treatment='GST',original=b64encode(b'%PDF-1.4 local fixture').decode())
    assert http.post(url,json=data).status_code==401
    result = http.post(url,json=data,headers=h)
    assert result.status_code==200,result.text
    row = result.json()
    assert row['cgst']==row['sgst']==9
    assert http.post(url,json=data,headers=h).status_code==409
    uid = str(row['id'])
    assert http.get(url+'/'+uid+'/original',headers=h).content.startswith(b'%PDF')
    data.update(invoice_number='TEST02',treatment='NON_GST',tax_rate=0,confirmed_total='100')
    assert http.post(url,json=data,headers=h).status_code==422
    data.update(reason='Reviewed supply classification')
    assert http.post(url,json=data,headers=h).status_code==409
    data.pop('original')
    assert http.post(url,json=data,headers=h).json()['balance']==100
    data.update(invoice_number='TEST03',treatment='GST',tax_rate=18,subtotal='100.03',confirmed_total='118.04',tax_mode='INTER')
    assert http.post(url,json=data,headers=h).json()['igst']==18.01
    assert http.patch('/api/v1/erp/accounts/invoices/'+uid,json={'clearance_status':'PAID'},headers=h).status_code==409
    pay = url+'/'+uid+'/receipts'
    payment = dict(amount='40',paid_on=str(today),reference='TESTREF')
    assert http.patch(pay,json=payment,headers=h).json()['balance']==78
    assert http.patch(pay,json=payment,headers=h).status_code==409
    payment.update(amount='79',reference='TEST2')
    assert http.patch(pay,json=payment,headers=h).status_code==422
    payment.update(amount='78')
    assert http.patch(pay,json=payment,headers=h).json()['clearance_status']=='PAID'


def test_calendar(postgres_workflow):
    http, _, _, today, *_ = postgres_workflow
    h = login(http)
    url = '/api/v1/erp/compliance/gst'
    data=dict(form='GSTR-3B',frequency='MONTHLY',month='2026-01',due_date=str(today))
    result=http.post(url,json=data,headers=h)
    assert result.status_code==200,result.text
    assert http.post(url,json=data,headers=h).status_code==409
    uid=result.json()['id']
    assert http.patch('/api/v1/erp/corporate-compliances/'+uid,json={'status':'FILED'},headers=h).status_code==409
    data.update(status='FILED',version=result.json()['updated_at'])
    assert http.patch(url+'/'+uid,json=data,headers=h).status_code==422
    data.update(filed_date=str(today),reference_number='AB1234567890123')
    assert http.patch(url+'/'+uid,json=data,headers=h).status_code==200
    assert http.patch(url+'/'+uid,json=data,headers=h).status_code==409


def test_reminders(postgres_workflow,monkeypatch):
    from app.api.v1.endpoints.reminders import dispatch,scheduled
    from app.core.config import settings
    from sqlalchemy import text
    http,sessions,_,today,_,owner,*_=postgres_workflow
    assert [d for d in range(8,-4,-1) if scheduled(d,1)]==[7,3,1,0,-1,-2,-3]
    h=login(http)
    url='/api/v1/erp/compliance/reminders'
    assert http.get('/api/v1/erp/scheduled-reminders').status_code==403
    monkeypatch.setattr(settings,'MD_ACCOUNTING_USER_ID',None)
    assert http.get(url,headers=h).status_code==403
    monkeypatch.setattr(settings,'MD_ACCOUNTING_USER_ID',owner)
    rule=dict(category='GST',recipients=[owner],enabled=True,interval_days=1,revision=0)
    result=http.put(url,headers=h,json=rule)
    assert result.status_code==200,result.text
    assert http.put(url,headers=h,json=rule).status_code==409
    sent=[]
    with sessions() as db:
        db.execute(text("insert into corporate_compliances(compliance_type,due_date) values('GSTR-1',:day)"),{'day':today})
        db.commit()
        dispatch(db,today,lambda *args:sent.append(args))
        dispatch(db,today,lambda *args:sent.append(args))
        assert len(sent)==1
        db.execute(text("update corporate_compliances set status='FILED'"))
        db.commit()
        from datetime import timedelta
        dispatch(db,today+timedelta(days=1),lambda *args:sent.append(args))
        assert len(sent)==1
    assert http.get(url,headers=h).json()['history'][0]['state']=='ACCEPTED'
