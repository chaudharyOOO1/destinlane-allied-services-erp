/** Simulated API contract checks. No real business data or external services. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';

const origin = process.env.FRONTEND_TEST_URL || 'http://127.0.0.1:5173';
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(new URL(origin).hostname));
const launch = () => puppeteer.launch({ executablePath: process.env.BROWSER_EXECUTABLE_PATH || '/usr/bin/chromium', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const record = () => ({ id: 'test-employee', employee_code: 'DASE0070', name: 'Local Employee', phone: '9876543210', branch: 'BR1', status: 'DRAFT', joining_status: 'DRAFT', version: 1, intimation_id: 'LOCAL-INTIMATION', profile: { name: 'Local Employee', father_name: 'Local Parent', phone: '9876543210', aadhaar_no: '123456789012', client_id: 1, branch: 'BR1' }, readiness: { missing_fields: [], missing_documents: [] } });
async function button(page, label) {
  await page.waitForFunction(label => [...document.querySelectorAll('button')].some(el => el.textContent.trim() === label && !el.disabled), {}, label);
  await page.evaluate(label => [...document.querySelectorAll('button')].find(el => el.textContent.trim() === label).click(), label);
}
async function intercept(page, module, handler) {
  await page.setRequestInterception(true);
  page.on('request', request => {
    const url = new URL(request.url());
    if (!url.pathname.startsWith('/api/v1/')) return request.continue();
    const path = url.pathname.replace('/api/v1', '');
    let response = { status: 200, data: {} };
    if (request.method() === 'OPTIONS') return request.respond({ status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET, POST, PATCH, PUT, OPTIONS' } });
    if (path === '/auth/me') response.data = { id: 1, role: 'OWNER', full_name: 'Local Management', must_change_password: false };
    else if (path === '/users/1/permissions') response.data = { permissions: { ...Object.fromEntries(['view', 'create', 'edit'].map(action => [`${module}.${action}`, true])), ...(module === 'billing' ? { 'clients.view': true } : {}) }, module_roles: { [module]: ['OWNER'] } };
    else if (path === '/erp/company/profile') response.data = { display_name: 'Local Company' };
    else response = handler(request, path) || { status: 404, data: { detail: `Unexpected request: ${path}` } };
    return request.respond({ status: response.status || 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' }, body: JSON.stringify(response.data) });
  });
  await page.evaluateOnNewDocument(() => localStorage.setItem('destinlane_access_token', 'local-test-token'));
}

for (const scenario of ['draft survives a directory outage', 'intimation survives a directory outage']) {
  test(`Employee ${scenario}`, async () => {
    const browser = await launch();
    try {
      const page = await browser.newPage();
      let saved = record(), writes = 0;
      const creation = scenario.startsWith('intimation');
      await intercept(page, 'employees', (request, path) => {
        if (request.method() === 'PATCH') {
          const body = JSON.parse(request.postData());
          assert.equal(body.version, saved.version, 'Draft edits use the last confirmed version');
          writes++;
          saved = { ...saved, version: saved.version + 1, profile: body.profile };
          return { data: saved };
        }
        if (path === '/erp/employees/workflow/intimations' && request.method() === 'POST') { writes++; saved = { ...saved, profile: JSON.parse(request.postData()) }; return { status: 201, data: saved }; }
        if (path === '/erp/employees') return writes ? { status: 503, data: { detail: 'Read outage' } } : { data: creation ? [] : [saved] };
        if (path === '/erp/employees/options') return { data: { clients: [{ id: 1, company_name: 'Local Client' }], branches: [{ code: 'BR1', name: 'Local Branch' }], sites: [], approvers: [] } };
        if (path.endsWith('/approvals') || path.endsWith('/approval-categories') || path.endsWith('/compliance') || path.endsWith('/documents') || path.endsWith('/history')) return { data: [] };
        if (path === '/erp/employees/workflow/joining/test-employee') return { data: saved };
      });
      await page.goto(`${origin}/employees`);
      if (creation) {
        await button(page, 'Employee Creation');
        for (const [name, value] of Object.entries(saved.profile)) {
          const input = await page.$(`input[name="${name}"]`);
          if (input) await input.type(value);
        }
        await page.select('select[name="client_id"]', '1');
        await page.select('select[name="branch"]', 'BR1');
        await button(page, 'Submit intimation & generate employee ID');
      } else {
        await button(page, 'Open file');
        await page.waitForSelector('[role="dialog"]');
        await page.type('[role="dialog"] input[name="name"]', ' Updated');
        await button(page, 'Save draft');
      }
      await page.waitForFunction(() => document.body.innerText.includes('could not refresh'));
      let text = await page.$eval('[role="dialog"]', element => element.innerText);
      assert.match(text, /DASE0070/);
      assert.match(text, creation ? /Intimation submitted/ : /Employee draft saved/);
      assert.equal(writes, 1);
      await page.type('[role="dialog"] input[name="name"]', ' Again');
      await button(page, 'Save draft');
      const version = creation ? 2 : 3;
      await page.waitForFunction(version => document.querySelector('[role="dialog"]').innerText.includes(`Version ${version}`), {}, version);
      assert.equal(writes, 2);
      text = await page.$eval('[role="dialog"]', element => element.innerText);
      assert.match(text, /Employee draft saved/);
    } finally { await browser.close(); }
  });
}

test('Billing saves server-generated drafts and uses numeric persisted totals', async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    let writes = 0;
    const invoice = { id: 7, client_id: 1, client_name: 'Local Client', invoice_number: 'AUTO-202610-1', billing_month: '2026-10', issue_date: '2026-10-19', due_date: '2026-10-31', subtotal: '1000.00', tax_amount: '180.00', tax_rate: '18.00', total_amount: '1180.00', status: 'DRAFT' };
    await intercept(page, 'billing', (request, path) => {
      if (path === '/erp/billing/invoices') return { data: [invoice, { ...invoice, id: 8, invoice_number: 'AUTO-202609-1', total_amount: '20.00' }] };
      if (path === '/erp/clients') return { data: [{ id: 1, company_name: 'Local Client' }] };
      if (path === '/erp/billing/generate') {
        writes++;
        const body = JSON.parse(request.postData());
        assert.deepEqual(Object.keys(body).sort(), ['client_id', 'month']);
        assert.equal(body.client_id, 1);
        return { data: { month: body.month, invoices_created: 1, invoices: [{ ...invoice, id: 9, invoice_number: 'SERVER-INVOICE-9' }] } };
      }
    });
    await page.goto(`${origin}/billing`);
    await page.waitForFunction(() => document.body.innerText.includes('₹1,200'));
    assert.doesNotMatch(await page.$eval('body', el => el.innerText), /Mark Paid|\+18% YoY|Estimated Monthly Shift Count/);
    await button(page, 'Generate Client Invoice');
    await page.select('select[aria-label="Invoice client"]', '1');
    await button(page, 'Generate drafts');
    await page.waitForFunction(() => document.body.innerText.includes('1 invoice draft(s) saved'));
    assert.equal(writes, 1);
    assert.match(await page.$eval('body', el => el.innerText), /SERVER-INVOICE-9/);
    await button(page, 'Done');
    await page.reload();
    await page.waitForFunction(() => document.body.innerText.includes('AUTO-202610-1'));
    assert.equal(writes, 1, 'Reloading reads the server without manufacturing invoices');
  } finally { await browser.close(); }
});

test('Employee submission remains confirmed after a lost file refresh and recovers without resubmission', async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    let saved = record(), writes = 0, recovered = false;
    await intercept(page, 'employees', (request, path) => {
      if (path.endsWith('/submit') && request.method() === 'POST') {
        assert.equal(JSON.parse(request.postData()).version, 1);
        writes++;
        saved = { ...saved, version: 2, status: 'ACTIVE', joining_status: 'APPROVED' };
        return { data: { employee_id: saved.id, status: 'APPROVED', final: true } };
      }
      if (path === '/erp/employees') return { data: [saved] };
      if (path === '/erp/employees/options') return { data: { clients: [{ id: 1, company_name: 'Local Client' }], branches: [{ code: 'BR1', name: 'Local Branch' }], sites: [], approvers: [] } };
      if (path.endsWith('/approvals') || path.endsWith('/approval-categories') || path.endsWith('/compliance') || path.endsWith('/documents') || path.endsWith('/history')) return { data: [] };
      if (path === '/erp/employees/workflow/joining/test-employee') return writes && !recovered ? { status: 503, data: { detail: 'Read outage' } } : { data: saved };
    });
    await page.goto(`${origin}/employees`);
    await button(page, 'Open file');
    await page.waitForSelector('[role="dialog"]');
    await button(page, 'Submit & activate');
    await page.waitForFunction(() => document.querySelector('[role="dialog"]').innerText.includes('could not fully refresh'));
    const text = await page.$eval('[role="dialog"]', element => element.innerText);
    assert.match(text, /Employee approved and activated/);
    assert.match(text, /DASE0070/);
    assert.match(text, /APPROVED/);
    assert.doesNotMatch(text, /Submit & activate/);
    const writable = await page.$$eval('[role="dialog"] button', elements => elements.filter(element => ['Update status', 'Upload document', 'Verify', 'Approve'].includes(element.textContent.trim()) && !element.matches(':disabled')).length);
    assert.equal(writable, 0, 'An unknown current version cannot enable another file mutation');
    assert.equal(writes, 1);
    recovered = true;
    await button(page, 'Refresh employee file');
    await page.waitForFunction(() => document.querySelector('[role="dialog"]').innerText.includes('Version 2'));
    assert.match(await page.$eval('[role="dialog"]', element => element.innerText), /latest saved version is loaded/);
    assert.equal(writes, 1, 'Recovery reads the saved file instead of repeating the submission');
  } finally { await browser.close(); }
});

test('Roster cancellation keeps the returned status and version when the list refresh fails', async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    const day = new Date().toISOString().slice(0, 10);
    let writes = 0;
    const row = { id: 17, guard_id: 1, site_id: 2, name: 'Local Employee', employee_code: 'DASE0070', site_name: 'Local Site', client_name: 'Local Client', branch: 'BR1', date: day, shift_type: 'DAY', status: 'SCHEDULED', version: 3 };
    await intercept(page, 'rosters', (request, path) => {
      if (path === '/erp/rosters/17/cancel') {
        const body = JSON.parse(request.postData());
        assert.equal(body.version, 3);
        assert.equal(body.reason, 'Client requested cancellation');
        writes++;
        return { data: { id: 17, status: 'CANCELLED', version: 4 } };
      }
      if (path === '/erp/rosters') return writes ? { status: 503, data: { detail: 'Read outage' } } : { data: [row] };
      if (path === '/erp/rosters/options') return { data: { sites: [] } };
      if (path.endsWith('/shortfall-analysis') || path.endsWith('/employees')) return { data: [] };
    });
    page.on('dialog', dialog => dialog.accept('Client requested cancellation'));
    await page.goto(`${origin}/rosters`);
    await button(page, 'Cancel');
    await page.waitForFunction(() => document.body.innerText.includes('cancellation was saved'));
    const text = await page.$eval('body', element => element.innerText);
    assert.match(text, /Assignment cancelled and retained in history/);
    assert.match(text, /CANCELLED/);
    assert.equal(await page.$$eval('button', buttons => buttons.filter(button => button.textContent.trim() === 'Cancel').length), 0);
    assert.equal(writes, 1);
  } finally { await browser.close(); }
});

test('Billing honours both persisted paid markers and excludes cancelled invoices from unpaid totals', async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    const invoice = { client_id: 1, client_name: 'Local Client', billing_month: '2026-10', issue_date: '2026-10-19', subtotal: '10.00', tax_amount: '0.00', tax_rate: '0.00', due_date: '2026-10-31' };
    const invoices = [
      { ...invoice, id: 1, invoice_number: 'LEGACY-PAID', total_amount: '10.00', status: 'PAID', clearance_status: 'PENDING' },
      { ...invoice, id: 2, invoice_number: 'CLEARED', total_amount: '20.00', status: 'SENT', clearance_status: 'PAID' },
      { ...invoice, id: 3, invoice_number: 'UNPAID', total_amount: '30.00', status: 'SENT', clearance_status: 'PENDING' },
      { ...invoice, id: 4, invoice_number: 'CANCELLED', total_amount: '40.00', status: 'CANCELLED', clearance_status: 'PENDING' },
    ];
    await intercept(page, 'billing', (request, path) => path === '/erp/billing/invoices' ? { data: invoices } : path === '/erp/clients' ? { data: [] } : undefined);
    await page.goto(`${origin}/billing`);
    await page.waitForFunction(() => document.body.innerText.includes('LEGACY-PAID'));
    const values = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.erp-panel')].flatMap(panel => {
      const labels = [...panel.querySelectorAll('p')];
      return labels.length >= 2 ? [[labels[0].textContent, labels[1].textContent]] : [];
    })));
    assert.match(values['Invoices marked paid'], /₹30(?:\.00)?$/);
    assert.match(values['Unpaid invoices'], /₹30(?:\.00)?$/);
  } finally { await browser.close(); }
});

test('Acting branch filters unpaid invoices and scopes a one-day draft', async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    let submitted;
    const invoice = { id: 1, client_id: 1, client_name: 'Local Hotel', billing_branch: 'DDN',
      invoice_number: 'DDN-ONE', billing_month: '2026-10', issue_date: '2026-10-19',
      due_date: '2026-10-26', subtotal: 700, total_amount: 700, status: 'SENT' };
    await intercept(page, 'billing', (request, path) => {
      if (path === '/erp/billing/branches') return { data: [{ code: 'DDN', name: 'Dehradun' }, { code: 'DEL', name: 'Delhi' }] };
      if (path === '/erp/billing/invoices') return { data: [invoice, { ...invoice, id: 2, billing_branch: 'DEL', invoice_number: 'DEL-TWO', total_amount: 1200 }] };
      if (path === '/erp/clients') return { data: [{ id: 1, company_name: 'Local Hotel', billing_cycle: 'DAILY', branch: 'DEL' }] };
      if (path === '/erp/billing/generate') {
        submitted = JSON.parse(request.postData());
        return { data: { invoices_created: 0, invoices: [] } };
      }
    });
    await page.goto(`${origin}/billing`);
    await page.waitForFunction(() => document.body.innerText.includes('DEL-TWO'));
    await page.select('select[aria-label="Acting branch"]', 'DDN');
    await page.waitForFunction(() => !document.body.innerText.includes('DEL-TWO'));
    const body = await page.$eval('body', el => el.innerText);
    assert.match(body, /DDN-ONE/);
    assert.doesNotMatch(body, /₹1,200|₹1,900/);
    await button(page, 'Generate Client Invoice');
    await page.select('select[aria-label="Invoice client"]', '1');
    await page.waitForSelector('input[type="date"]');
    await page.$eval('input[type="date"]', el => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '2026-10-22');
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await page.select('select[aria-label="GST treatment"]', 'NONE');
    await button(page, 'Generate drafts');
    await page.waitForFunction(() => document.body.innerText.includes('No new invoice drafts'));
    assert.deepEqual(submitted, { client_id: 1, branch: 'DDN', month: '2026-10', service_start: '2026-10-22', service_end: '2026-10-22', gst_mode: 'NONE' });
  } finally { await browser.close(); }
});

test('ODC scope saves two names and a day without staff or roster selection', async () => {
  const browser=await launch();
  try {
    const page=await browser.newPage();
    let submitted;
    await intercept(page,'contracts',(request,path)=>{
      if(path==='/erp/contracts/options') return {data:{clients:[{id:1,company_name:'Local Hotel',branch:'DDN'}],sites:[],branches:[{code:'DDN',name:'Dehradun'}]}};
      if(path==='/erp/contracts'){
        if(request.method()==='POST') submitted=JSON.parse(request.postData());
        return {data:[]};
      }
    });
    await page.goto(origin+'/contracts');
    await button(page,'Add contract');
    await page.select('#scope-of-work-type','ODC');
    await page.select('#client','1');
    await page.select('#status','ACTIVE');
    await page.type('[id^=planned-headcount]','2');
    await page.type('textarea','Local A\nLocal B');
    await page.$eval('[id^=suggested-first-date]',el=>{
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'2026-10-22');
      el.dispatchEvent(new Event('input',{bubbles:true}));
    });
    await button(page,'Save record');
    await page.waitForFunction(()=>document.body.innerText.includes('Contract saved.'),{timeout:5000});
    assert.deepEqual(submitted.odc,{headcount:2,names:['Local A','Local B'],rate:null,branch:'DDN'});
    assert.equal(submitted.contract_end_date,null);
  } finally {await browser.close();}
});

for(const mode of ['ODC','Manual']) test(mode+' invoice saves and opens a printable draft',async()=>{
  const browser=await launch();
  try{
    const page=await browser.newPage();
    let data;
    await intercept(page,'billing',(req,path)=>{
      if(path==='/erp/billing/invoices')return {data:[]};
      if(path==='/erp/billing/branches')return {data:[{code:'DDN',name:'Dehradun'}]};
      if(path==='/erp/clients')return {data:[{id:1,company_name:'Test Hotel',branch:'DDN'}]};
      if(path==='/erp/billing/direct-options')return {data:{sites:[],jobs:[{id:5,version:2,client_id:1,branch:'DDN',quantity:2,rate:'100',date:'2026-10-22',reference:'JOB5'}]}};
      if(path==='/erp/billing/direct'||path==='/erp/billing/odc'){
        data=JSON.parse(req.postData());
        return {data:{id:7,client_id:1,billing_branch:'DDN',invoice_number:'LOCAL-5',status:'DRAFT',subtotal:200,total_amount:200,tax_amount:0,issue_date:'2026-10-22',due_date:'2026-10-22',billing_month:'2026-10'}};
      }
    });
    await page.goto(origin+'/billing');
    await button(page,mode+' invoice');
    if(mode==='ODC'){
      await page.select('#client','1');
      await page.waitForSelector('#odc-rate');
      await page.select('#odc-rate','5');
      await page.type('form input[type=number]','2');
    }else{
      await page.waitForSelector('#client');
      await page.select('#client','1');
      await page.type('#invoice-reference','LOCAL-5');
      await page.type('#work-description','Event');
      await page.type('[id^="unit-rate"]','200');
    }
    await page.select('#gst-treatment','NONE');
    await button(page,'Save invoice draft');
    await button(page,'View / print invoice');
    await page.waitForFunction(()=>document.body.innerText.includes('Test Hotel')&&document.body.innerText.includes('Payment due on'),{timeout:5000});
    assert.equal(data.branch,'DDN');
    if(mode==='ODC')assert.equal(data.contract_id,5);
    else assert.equal(data.invoice_number,'LOCAL-5');
  }finally{await browser.close();}
});

test('ODC combines daily counts without a job or names', async () => {
  const browser=await launch();
  try {
    const page=await browser.newPage();
    let request, writes=0;
    await intercept(page,'billing',(req,path)=>{
      if(path==='/erp/billing/invoices') return {data:[]};
      if(path==='/erp/billing/branches') return {data:[{code:'DDN',name:'Dehradun'},{code:'DEL',name:'Delhi'}]};
      if(path==='/erp/clients') return {data:[{id:1,company_name:'Test Hotel',branch:'DEL'}]};
      if(path==='/erp/billing/odc'){
        request=JSON.parse(req.postData());
        writes++;
        return {data:{id:11,client_id:1,billing_branch:'DDN',invoice_number:'ODC-TEST',total_amount:9600,subtotal:9600,
          tax_amount:0,due_date:'2026-11-01',status:'DRAFT',notes:'Total person-days: 12'}};
      }
    });
    await page.goto(origin+'/billing');
    await button(page,'ODC invoice');
    await page.select('#client','1');
    await page.select('#acting-branch','DDN');
    const setDate=(index,value)=>page.$$eval('form input[type=date]',(rows,i,v)=>{
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(rows[i],v);
      rows[i].dispatchEvent(new Event('input',{bubbles:true}));
    },index,value);
    await setDate(0,'2026-10-31');
    const [count,rate]=await page.$$('form input[type=number]');
    await count.type('5');
    await rate.type('800');
    await button(page,'+ Add day');
    const fields=await page.$$('form input[type=number]');
    assert.equal(await fields[3].evaluate(el=>el.value),'800');
    await fields[2].type('7');
    await setDate(1,'2026-10-31');
    await page.waitForFunction(()=>document.body.innerText.includes('Use one headcount'),{timeout:4000});
    await setDate(1,'2026-11-01');
    await page.select('#gst-treatment','NONE');
    await page.waitForFunction(()=>document.body.innerText.includes('12 person-days')&&document.body.innerText.includes('₹9,600'),{timeout:4000});
    await button(page,'Save invoice draft');
    await button(page,'View / print invoice');
    await page.waitForFunction(()=>document.body.innerText.includes('Total person-days: 12'),{timeout:4000});
    assert.equal(writes,1);
    assert.deepEqual(request,{client_id:1,branch:'DDN',description:'',gst:'NONE',days:[
      {day:'2026-10-31',headcount:5,rate:'800'},{day:'2026-11-01',headcount:7,rate:'800'}]});
  } finally {await browser.close();}
});


test('Daily actuals print separately from the optional personnel list',async()=>{
  const browser=await launch();
  try{
    const page=await browser.newPage();
    const days=[{day:'2026-12-10',headcount:14,rate:'1000'},{day:'2026-12-11',headcount:10,rate:'1000'}];
    let submitted;
    await intercept(page,'billing',(req,path)=>{
      if(path==='/erp/billing/invoices')return {data:[]};
      if(path==='/erp/billing/branches')return {data:[{code:'DDN',name:'Dehradun'}]};
      if(path==='/erp/clients')return {data:[{id:1,company_name:'Example Hotel',branch:'DDN',billing_address:'Example Road, Dehradun'}]};
      if(path==='/erp/billing/direct-options')return {data:{jobs:[{id:7,client_id:1,version:1,branch:'DDN',quantity:12,rate:'1000',reference:'JOB7',date:days[0].day}]}};
      if(path==='/erp/billing/odc'){
        submitted=JSON.parse(req.postData());
        return {data:{id:45,client_id:1,billing_branch:'DDN',invoice_number:'ODC-TEST',total_amount:24000,subtotal:24000,
          notes:'Event staff for outdoor catering',odc_days:days,service_start:days[0].day,service_end:days[1].day,
          tax_rate:0,tax_amount:0,issue_date:'2026-12-12',due_date:'2026-12-12',status:'DRAFT'}};
      }
      if(path==='/erp/billing/odc/45/summary')return {data:days.map(d=>({...d,names:Array.from({length:d.headcount},(_,i)=>'Example worker '+(i+1))}))};
    });
    await page.goto(origin+'/billing');
    await button(page,'ODC invoice');
    await page.select('#client','1');
    await page.waitForSelector('#odc-rate');
    await page.select('#odc-rate','7');
    await page.type('form input[type=number]','14');
    await page.click('details summary');
    await page.type('textarea','Example worker 1');
    await button(page,'+ Add day');
    await (await page.$$('form input[type=number]'))[2].type('10');
    await page.select('#gst-treatment','NONE');
    await button(page,'Save invoice draft');
    await button(page,'View / print invoice');
    assert.equal(submitted.days[0].names[0],'Example worker 1');
    assert.equal(submitted.days[1].headcount,10);
    const invoice=await page.$eval('article.invoice-print-sheet',el=>el.innerText);
    assert.match(invoice,/Twenty-Four Thousand Only/);
    assert.doesNotMatch(invoice,/Example worker/);
    if(process.env.ODC_PROOF) await page.pdf({path:process.env.ODC_PROOF+'-invoice.pdf',preferCSSPageSize:true,printBackground:true});
    await button(page,'Deployment summary');
    await page.waitForFunction(()=>document.body.innerText.includes('24 person-days'),{timeout:5000});
    const summary=await page.$eval('article.invoice-print-sheet',el=>el.innerText);
    assert.match(summary,/Example worker 14/);
    assert.doesNotMatch(summary,/Amount in words/);
    if(process.env.ODC_PROOF) await page.pdf({path:process.env.ODC_PROOF+'-summary.pdf',preferCSSPageSize:true,printBackground:true});
  }finally{await browser.close();}
});

test('Issue, review mail drafts and confirm external sends separately', async()=>{
  const browser=await launch();
  try{
    const page=await browser.newPage();
    let writes=0;
    await intercept(page,'billing',(req,path)=>{
      if(path==='/erp/billing/invoices') return {data:[{id:3,client_id:1,client_name:'Test Hotel',invoice_number:'TEST-03',status:'DRAFT',updated_at:'v1',total_amount:24000,subtotal:24000,issue_date:'2026-12-16',due_date:'2026-12-19'}]};
      if(path==='/erp/clients')return {data:[{id:1,contact_email:'client@example.org'}]};
      if(path.endsWith('/issue'))return {data:{status:'SENT',updated_at:'v2'}};
      if(path.endsWith('/confirm-mail')){
        writes++;
        return {data:{event:{...JSON.parse(req.postData()),confirmed_at:'2026-12-16T10:00:00Z'},updated_at:'v3'}};
      }
      return {data:[]};
    });
    await page.goto(origin+'/billing');
    await button(page,'Issue invoice');
    await button(page,'Confirm issue');
    await page.waitForSelector('article.invoice-print-sheet');
    await page.keyboard.press('Escape');
    await button(page,'Send to customer');
    await page.waitForSelector('textarea');
    assert.match(await page.$eval('textarea',el=>el.value),/attached invoice TEST-03/);
    assert.equal(writes,0);
    await button(page,'I sent the invoice');
    await button(page,'Send reminder');
    await page.waitForSelector('textarea');
    assert.match(await page.$eval('textarea',el=>el.value),/outstanding balance/);
    await button(page,'I sent the reminder');
    await page.waitForFunction(()=>document.body.innerText.includes('Reminders: 1'));
    assert.equal(writes,2);
  }finally{await browser.close();}
});
