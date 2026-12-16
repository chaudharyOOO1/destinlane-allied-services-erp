from app.core.config import settings
from test_billing_validation import postgres_workflow, bootstrap_invoice, auth
from test_md_accounting import BASE
from sqlalchemy import text


def test_open_to_collect(postgres_workflow,monkeypatch):
    bootstrap_invoice(postgres_workflow)
    http,sessions,_,today,start,owner,*_=postgres_workflow
    start=today.replace(day=1)
    monkeypatch.setattr(settings,'MD_ACCOUNTING_USER_ID',owner)
    hdr=auth(http)
    get=lambda path:http.get(BASE+path,headers=hdr).json()
    post=lambda path,payload:http.post(BASE+path,headers=hdr,json=payload)
    assert http.get(BASE+'/receivables',headers=auth(http,'TEST-HR')).status_code==403
    fields=dict(version=get('/setup')['version'],incorporation=str(start),start=str(start),bank=100,cash=0,
                creditors=0,debtors=0,capital=90,personal=0,retained=0,reason='Test reconciled balance')
    assert post('/opening/post',fields).status_code==422
    fields['capital']=100
    response=post('/opening/post',fields)
    assert response.status_code==200,response.text
    assert post('/opening/post',fields).status_code==409
    assert get('/receivables')==[]
    with sessions() as db:
        db.execute(text("update invoices set issue_date=:today,status='SENT',subtotal=100,cgst=9,sgst=9,igst=0,total_amount=118,tax_amount=18"),{'today':today})
        db.commit()
    inv=get('/receivables')[0]
    path=f"/receivables/{inv['id']}/post"
    sale=post(path,dict(action='sale',updated_at=inv['updated_at']))
    assert sale.status_code==200,sale.text
    inv=get('/receivables')[0]
    payment=dict(action='receipt',day=str(today),bank_id=next(b['id'] for b in get('/transactions/options')['banks'] if b['is_bank']),
                 received=60,tds=2,reference='Example',updated_at=inv['updated_at'])
    first=post(path,payment)
    assert first.status_code==200,first.text
    assert post(path,payment).status_code==409
    inv=get('/receivables')[0]
    assert inv['balance']=='56.00'
    payment.update(updated_at=inv['updated_at'])
    assert post(path,payment).status_code==422
    payment.update(received=56,tds=0,reference='Example2')
    last=post(path,payment)
    assert last.json()['clearance']=='PAID'
    assert get('/receivables')==[]
    assert get('/transactions/dashboard')['bank_cash_total']=='216.00'
    reverse=lambda r:post(f"/journals/{r.json()['voucher']}/reverse",dict(version=2,entry_date=str(today),reason='Example correction'))
    assert reverse(sale).status_code==409
    assert reverse(last).status_code==201
    assert get('/receivables')[0]['balance']=='56.00'
    tax=get('/tax-review?month='+str(today))
    assert tax['1300']=='2.00' and tax['2101']=='9.00'
    csv=f'Axis Bank\nTran Date,Chq No,Particulars,Debit,Credit,Balance,Branch Name\n{today:%d/%m/%Y},ABC,Test,,60,160,Local\n'
    upload=lambda:http.post(BASE+'/bank/import',headers=hdr,data={'account_id':payment['bank_id']},files={'file':('axis.csv',csv.encode(),'text/csv')})
    assert upload().json()['inserted']==1
    assert upload().json()['skipped']==1
    options=get('/transactions/options')
    expense=next(c for c in options['categories']['MONEY_OUT'] if c['id']=='EXPENSE')['accounts'][0]['id']
    preview=post('/transactions/preview',dict(transaction_type='MONEY_OUT',category='EXPENSE',
        entry_date=str(today),bank_account_id=options['personal'],counter_account_id=expense,
        amount=10,party='Test',purpose='Test business expense'))
    assert preview.json()['journal']['kind']=='JOURNAL'
