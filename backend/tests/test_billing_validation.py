"""Regression first: original unpatched invoice validation must fail."""
from concurrent.futures import ThreadPoolExecutor
from fastapi.testclient import TestClient
from sqlalchemy import text
from app.main import app
from test_postgres_workflow import postgres_workflow, test_bootstrap_and_employee_to_invoice as bootstrap_invoice

def auth(http,user="TEST-OWNER"):
 r=http.post("/api/v1/auth/login",json={"login_id":user,"password":"local-test-password"})
 assert r.status_code==200, r.text
 return {"Authorization":"Bearer "+r.json()["access_token"]}

def test_invalid_client_identifiers_are_422_and_never_write(postgres_workflow):
 http,sessions,eng,today,*_=postgres_workflow
 hdr=auth(http)
 invalid=["INVALID-CLIENT-ID","1abc", "-1", -1, 0, True, [], {}, 0.2, "2.3", "9"*200]
 with TestClient(app, raise_server_exceptions=False) as safe:
  for raw in invalid:
   res=safe.post("/api/v1/erp/billing/generate",json={"month":today.strftime("%Y-%m"),"client_id":raw},headers=hdr)
   assert res.status_code==422,(repr(raw),res.status_code,res.text[:250])
 with sessions() as db:
  assert db.execute(text("select count(*) from invoices")).scalar_one()==0

def test_valid_optional_and_numeric_string_client_id_continue_to_work(postgres_workflow):
 http,sessions,eng,today,start,owner_id,hr_id,client_id,site_id,objects=postgres_workflow
 hdr=auth(http)
 for data in [{"month":today.strftime("%Y-%m")},{"month":today.strftime("%Y-%m"),"client_id":None},{"month":today.strftime("%Y-%m"),"client_id":client_id},{"month":today.strftime("%Y-%m"),"client_id":str(client_id)}]:
  res=http.post("/api/v1/erp/billing/generate",json=data,headers=hdr)
  assert res.status_code==200,(data,res.status_code,res.text[:250])

def test_billing_invoice_generation_retrieval_and_idempotent_retry(postgres_workflow):
 bootstrap_invoice(postgres_workflow)
 http,sessions,eng,today,start,owner_id,hr_id,client_id,site_id,objects=postgres_workflow
 hdr=auth(http)
 results=http.get("/api/v1/erp/billing/invoices",headers=hdr)
 assert results.status_code==200
 assert len(results.json())==1
 invoice=results.json()[0]
 assert invoice["status"]=="DRAFT"
 for _ in range(2):
  res=http.post("/api/v1/erp/billing/generate",json={"month":today.strftime("%Y-%m"),"client_id":client_id},headers=hdr)
  assert res.status_code==200 and res.json()["invoices_created"]==0,res.text
 with sessions() as db:
  assert db.execute(text("select count(*) from invoices")).scalar_one()==1


def test_parallel_invoice_generation_creates_exactly_one(postgres_workflow):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier
    bootstrap_invoice(postgres_workflow)
    http,sessions,eng,today,start,owner_id,hr_id,client_id,site_id,objects=postgres_workflow
    hdr=auth(http)
    with sessions() as db:
        db.execute(text("delete from invoices"))
        db.commit()
    barrier=Barrier(2)
    def issue():
        barrier.wait(timeout=8)
        with TestClient(app,raise_server_exceptions=False) as safe:
            res=safe.post("/api/v1/erp/billing/generate",json={"month":today.strftime("%Y-%m"),"client_id":client_id},headers=hdr)
        return res.status_code, (res.json() if res.status_code==200 else res.text[:300])
    with ThreadPoolExecutor(max_workers=2) as pool:
        futures=[pool.submit(issue) for _ in range(2)]
        results=[f.result(timeout=18) for f in futures]
    assert [r[0] for r in results]==[200,200],results
    assert sorted(r[1]["invoices_created"] for r in results)==[0,1],results
    with sessions() as db:
        assert db.execute(text("select count(*) from invoices")).scalar_one()==1



def test_odc_daily_no_gst_and_monthly_overlap(postgres_workflow):
    bootstrap_invoice(postgres_workflow)
    http, sessions, _, today, _, _, _, client_id, *_ = postgres_workflow
    hdr = auth(http)
    url = '/api/v1/erp/billing/generate'
    month = {'month':today.strftime('%Y-%m'), 'client_id':client_id}
    daily = {**month,'service_start':today.isoformat(),'service_end':today.isoformat(),'gst_mode':'NONE'}
    assert http.post(url, headers=hdr, json=daily).json()['invoices_created'] == 0
    with sessions() as db:
        db.execute(text('delete from invoices'))
        db.commit()
    for invalid in [{'service_end':'bad'}, {'gst_mode':'unknown'}, {'client_id':None}]:
        assert http.post(url, headers=hdr, json={**daily,**invalid}).status_code == 422
    invoice = http.post(url, headers=hdr, json=daily).json()['invoices'][0]
    assert float(invoice['total_amount']) == float(invoice['subtotal']) == 1375
    assert all(float(invoice[k]) == 0 for k in ['tax_rate','cgst','sgst','igst','tax_amount'])
    for period in [daily,month]:
        retry = http.post(url, headers=hdr, json=period).json()
        assert retry['invoices_created'] == 0
        assert retry['skipped'][0]['invoice'] == invoice['invoice_number']


def test_branch_ownership_and_server_terms_without_headcount(postgres_workflow):
    from datetime import date, timedelta
    bootstrap_invoice(postgres_workflow)
    http, sessions, _, today, _, _, _, client_id, site_id, _ = postgres_workflow
    hdr = auth(http)
    with sessions() as db:
        db.execute(text('delete from invoices'))
        db.execute(text("update company_settings set profile=jsonb_set(profile::jsonb,'{branches}',cast(:branches as jsonb))"),
                   {'branches':'[{"code":"BR-1","name":"Delhi"},{"code":"DDN","name":"Dehradun"}]'})
        db.execute(text("update clients set credit_terms_days=7 where id=:id"), {'id':client_id})
        db.execute(text("update sites set branch='DDN' where id=:id"), {'id':site_id})
        db.commit()
    url = '/api/v1/erp/billing/'
    data = {'month':today.strftime('%Y-%m'), 'client_id':client_id,'gst_mode':'NONE'}
    assert {'code':'DDN','name':'Dehradun'} in http.get(url+'branches',headers=hdr).json()
    assert http.post(url+'generate',headers=hdr,json={**data,'branch':'BR-1'}).json()['invoices_created'] == 0
    invoice = http.post(url+'generate',headers=hdr,json={**data,'branch':'DDN'}).json()['invoices'][0]
    assert invoice['billing_branch'] == 'DDN'
    assert date.fromisoformat(invoice['due_date']) == date.fromisoformat(invoice['issue_date']) + timedelta(days=7)
    with sessions() as db:
        db.execute(text("update sites set branch='BR-1' where id=:id"), {'id':site_id})
        db.commit()
    assert http.get(url+'invoices?branch=BR-1',headers=hdr).json() == []
    assert http.get(url+'invoices?branch=DDN',headers=hdr).json()[0]['id'] == invoice['id']


def test_manual_invoice_requires_site_for_cross_branch_client(postgres_workflow):
    http, sessions, _, today, _, _, _, client_id, site_id, _ = postgres_workflow
    with sessions() as db:
        db.execute(text("update sites set branch='DDN' where id=:id"), {'id':site_id})
        db.commit()
    hdr = auth(http)
    url = '/api/v1/erp/accounts/invoices'
    data = {'client_id':client_id,'invoice_number':'LOCAL-MANUAL','billing_month':today.strftime('%Y-%m'),
            'due_date':today.isoformat(),'subtotal':'500'}
    assert http.post(url,headers=hdr,json=data).status_code == 422
    assert http.post(url,headers=hdr,json={**data,'service_site_id':site_id+1}).status_code == 422
    invoice = http.post(url,headers=hdr,json={**data,'service_site_id':site_id}).json()
    assert invoice['billing_branch'] == 'DDN'
    assert invoice['due_date'] == today.isoformat()


def test_minimal_odc_setup_postgres(postgres_workflow):
    http, sessions, *_ = postgres_workflow
    hdr = auth(http)
    base = '/api/v1/erp/'
    # The fixture seeds client and site 0001 directly, outside the allocation endpoints.
    with sessions() as db:
        db.execute(text('update client_code_counter set next_number=2 where id=1'))
        db.execute(text('update site_code_counter set next_number=2 where id=1'))
        db.commit()
    for name in ['ODC One', 'ODC Two']:
        result = http.post(base+'clients',headers=hdr,json={'company_name':name,'branch':'BR-1'})
        assert result.status_code == 201, result.text
        client = result.json()
        assert client['credit_terms_days'] is None and not client['gstin']
    draft = http.post(base+'contracts',headers=hdr,json={'client_id':client['id']})
    assert draft.status_code == 201, draft.text
    assert draft.json()['contract_number'].startswith('JOB-')
    site = http.post(base+'sites',headers=hdr,json={'site_name':'ODC One Site','client_id':client['id']})
    assert site.status_code == 201, site.text
    assert site.json()['branch'] == 'BR-1'


def test_issue_saved_draft_once(postgres_workflow):
    bootstrap_invoice(postgres_workflow)
    http, sessions, _, _, _, _, hr_id, *_ = postgres_workflow
    hdr = auth(http)
    base = '/api/v1/erp/billing/invoices'
    draft = http.get(base,headers=hdr).json()[0]
    url = f"{base}/{draft['id']}/issue"
    payload = {'updated_at':draft['updated_at']}
    assert http.patch(url,json=payload).status_code == 401
    assert http.patch(url,headers=auth(http,'TEST-HR'),json=payload).status_code == 403
    assert http.patch(url,headers=hdr,json={**payload,'status':'PAID'}).status_code == 422
    assert http.patch(url,headers=hdr,json={'updated_at':'2020-01-01T00:00:00Z'}).status_code == 409
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda _:http.patch(url,headers=hdr,json=payload).status_code,range(2)))
    assert sorted(results)==[200,409]
    rows = http.get(base,headers=hdr).json()
    assert len(rows)==1 and rows[0]['status']=='SENT' and rows[0]['clearance_status']=='PENDING'
    for key in ('id','invoice_number','total_amount','issue_date','due_date','billing_branch','notes'):
        assert rows[0][key]==draft[key]
    assert http.patch(url,headers=hdr,json={'updated_at':rows[0]['updated_at']}).status_code==409
    mail = f"{base}/{draft['id']}/confirm-mail"
    fields = dict(updated_at=rows[0]['updated_at'],kind='invoice',recipient='billing@example.org')
    assert http.patch(mail,headers=auth(http,'TEST-HR'),json=fields).status_code==403
    assert http.patch(mail,headers=hdr,json={**fields,'kind':'reminder'}).status_code==409
    first=http.patch(mail,headers=hdr,json=fields)
    assert first.status_code==200, first.text
    assert http.patch(mail,headers=hdr,json=fields).status_code==409
    fields['updated_at']=first.json()['updated_at']
    assert http.patch(mail,headers=hdr,json=fields).status_code==409
    fields['kind']='reminder'
    assert http.patch(mail,headers=hdr,json=fields).status_code==200
    assert http.patch(mail,headers=hdr,json=fields).status_code==409
    saved=http.get(base,headers=hdr).json()[0]
    assert [item['kind'] for item in saved['mail_history']]==['invoice','reminder']
    assert saved['clearance_status']=='PENDING'
