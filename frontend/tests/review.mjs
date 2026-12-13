import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import {preview} from 'vite';
const server=await preview({preview:{host:'127.0.0.1',port:4199,strictPort:true}});
const browser=await puppeteer.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
try{
  const page=await browser.newPage();
  const issues=[];
  page.on('request',r=>{if(r.url().includes('/api/'))issues.push('API request');});
  page.on('pageerror',e=>issues.push(e.message));
  const base='http://127.0.0.1:4199';
  await page.setViewport({width:375,height:812});
  await page.goto(base+'/login',{waitUntil:'networkidle0'});
  assert.ok(await page.$('fieldset[disabled]'));
  await page.waitForSelector('img[alt="Map of India"]');
  assert.equal(await page.$('[aria-label^="PIN "]'),null);
  await page.click('section > button');
  await page.waitForSelector('aside',{timeout:5000});
  await page.setViewport({width:1366,height:900});
  for(const [path,title] of [['erp','Business overview'],['billing','Record invoice or payment'],['compliance','GST compliance'],['clients','Example client'],['users','Sandeep']]){
    await page.goto(base+'/'+path,{waitUntil:'networkidle0'});
    if(['erp','clients'].includes(path)){
      await page.waitForSelector('[aria-label^="PIN 110001"]',{timeout:5000});
    }
    if(path==='clients'){
      await page.type('input[placeholder="248001"]','248001');
      await page.waitForSelector('[aria-label^="PIN 248001"][aria-pressed="true"]',{timeout:3000});
      await page.click('[aria-label^="PIN 110001"]');
      await page.waitForSelector('[aria-label^="PIN 110001"][aria-pressed="true"]',{timeout:3000});
    }
    const body=await page.evaluate(()=>document.body.innerText);
    console.log(path,body.includes(title));
    assert.ok(body.includes(title),body.slice(-220));
    if(path==='billing'){
      const sample=await browser.newPage();
      await sample.setContent('<p>Invoice No: EX/123</p><p>Grand total INR 1,180.00</p>');
      const bytes=await sample.pdf();
      await sample.close();
      for(const label of ['Record invoice or payment','Upload']){
        await page.locator('text/'+label).setTimeout(4000).click();
      }
      await page.evaluate(data=>{
        const transfer=new DataTransfer();
        transfer.items.add(new File([new Uint8Array(data)],'example.pdf',{type:'application/pdf'}));
        const field=document.querySelector('input[type=file]');
        field.files=transfer.files;
        field.dispatchEvent(new Event('change',{bubbles:true}));
      },[...bytes]);
      await page.waitForFunction(()=>document.body.innerText.includes('EX/123')&&document.body.innerText.includes('1,180.00'),{timeout:10000});
    }
  }
  assert.deepEqual(issues,[]);
}finally{await browser.close();await server.close();}
