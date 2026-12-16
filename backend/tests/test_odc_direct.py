from sqlalchemy import text
from test_postgres_workflow import postgres_workflow
from test_billing_validation import auth


def test_odc_without_employees(postgres_workflow):
    http,sessions,_,today,_,_,_,client_id,_,_=postgres_workflow
    headers=auth(http)
    base='/api/v1/erp/'
    job={'client_id':client_id,'contract_start_date':today.isoformat(),'status':'ACTIVE',
         'credit_terms_days':0,'scope_of_work':'Banquet',
         'odc':{'headcount':2,'names':['Local A'],'branch':'BR-1','rate':'450.50'}}
    def post(path, data):
        return http.post(base+path,headers=headers,json=data)
    assert post('contracts',job).status_code==422
    job['odc']['names'].append('Local B')
    res=post('contracts',job)
    assert res.status_code==201,res.text
    job_id=res.json()['id']
    assert res.json()['contract_end_date']==today.isoformat()
    options=http.get(base+'billing/direct-options',headers=headers).json()
    assert options['jobs'][0]['quantity']==2 and 'Local A' not in str(options)
    body={'client_id':client_id,'odc_id':job_id,'branch':'BR-1','version':1,'gst':'NONE'}
    for change in [{'branch':'WRONG'},{'version':2},{'client_id':client_id+1}]:
        assert post('billing/direct',{**body,**change}).status_code in (422,409)
    res=post('billing/direct',{**body,'quantity':100,'rate':'1'})
    assert res.status_code==201,res.text
    inv=res.json()
    assert float(inv['total_amount'])==901 and inv['issue_date']==inv['due_date']
    assert inv['billing_branch']=='BR-1' and 'Local A' not in inv['notes']
    assert post('billing/direct',body).status_code==409
    assert not http.get(base+'billing/direct-options',headers=headers).json()['jobs']
    with sessions() as db:
        for table in ['employees','attendance','shift_rosters']:
            assert db.execute(text('select count(*) from '+table)).scalar()==0


def test_manual_draft(postgres_workflow):
    http,_,_,today,_,_,_,client_id,site_id,_=postgres_workflow
    headers=auth(http)
    body={'client_id':client_id,'branch':'BR-1','site_id':site_id,'service_date':today.isoformat(),
          'invoice_number':'M-432','description':'Event','quantity':3,'rate':'100.00','gst':'INTRA'}
    def save(data):
        return http.post('/api/v1/erp/billing/direct',headers=headers,json=data)
    assert save({**body,'rate':0}).status_code==422
    result=save(body)
    assert result.status_code==201,result.text
    invoice=result.json()
    assert invoice['status']=='DRAFT' and float(invoice['total_amount'])==354
    assert float(invoice['cgst'])==float(invoice['sgst'])==27
    assert save(body).status_code==409


def test_odc_rate_at_billing_and_print_names(postgres_workflow):
    http,_,_,today,_,_,_,client_id,_,_=postgres_workflow
    headers=auth(http)
    base='/api/v1/erp/'
    job={'client_id':client_id,'contract_start_date':today.isoformat(),'status':'ACTIVE',
         'odc':{'headcount':1,'names':['Test Person'],'branch':'BR-1'}}
    record=http.post(base+'contracts',headers=headers,json=job).json()
    body={'client_id':client_id,'odc_id':record['id'],'branch':'BR-1','version':1,'gst':'INTER','include_names':True}
    assert http.post(base+'billing/direct',headers=headers,json=body).status_code==422
    res=http.post(base+'billing/direct',headers=headers,json={**body,'rate':'500'})
    assert res.status_code==201,res.text
    assert 'Test Person' in res.json()['notes'] and float(res.json()['igst'])==90
    patch={'version':1,'profile':{**job,'contract_number':record['contract_number']}}
    assert http.patch(base+'contracts/'+str(record['id']),headers=headers,json=patch).status_code==409
