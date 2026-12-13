// Suggestions only. Never decide tax treatment or choose a customer from a PDF.
export function invoiceHints(source){
  const fields=[];
  const capture=(label,pattern)=>{
    const match=source.match(pattern);
    if(match)fields.push([label,match[1].trim()]);
  };
  capture('Invoice number',/\binvoice\s*(?:no\.?|number|#)\s*[:#-]?\s*([\w./-]{1,100})/i);
  capture('Issue date',/\b(?:invoice\s+)?date\s*[:.-]?\s*(\d{1,4}[.\s/-](?:\d{1,2}|[a-z]{3,9})[.\s/-]\d{2,4})/i);
  capture('Billed to',/\b(?:bill(?:ed)?\s+to|client name|buyer)\s*:?\s*([^\n]{2,100})/i);
  const ids=new Set(source.toUpperCase().match(/\b\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]\b/g));
  for(const id of ids)fields.push(['GSTIN on document',id]);
  for(const [label,key] of [['Supply value','taxable (?:amount|value)|sub ?total'],['CGST','cgst'],['SGST','sgst'],['IGST','igst'],['Invoice total','grand total|total invoice value|invoice total|total amount']]){
    capture(label,new RegExp('\\b(?:'+key+')\\s*(?:@?\\s*[0-9.]+\\s*%)?\\s*[:=-]?\\s*(?:₹|Rs\\.?|INR)?\\s*([0-9][0-9,]*(?:\\.[0-9]{1,2})?)(?![0-9.,%])','i'));
  }
  return fields;
}

export async function extractPdf(file){
  const pdf=await import('pdfjs-dist');
  const worker=await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdf.GlobalWorkerOptions.workerSrc=worker.default;
  const task=pdf.getDocument({data:await file.arrayBuffer(),isEvalSupported:false,useWorkerFetch:false});
  const timeout=setTimeout(()=>task.destroy(),12000);
  try{
    const document=await task.promise;
    let source='';
    for(let i=1;i<=Math.min(document.numPages,3);i++){
      const page=await document.getPage(i);
      const content=await page.getTextContent();
      for(const item of content.items){
        if(source.length>100000)break;
        if(item.str)source+=item.str+(item.hasEOL?'\n':' ');
      }
    }
    return invoiceHints(source);
  }finally{clearTimeout(timeout);await task.destroy();}
}
