import test from 'node:test';
import assert from 'node:assert/strict';
import {invoiceHints} from '../src/utils/invoiceHints.js';

test('reads labelled fields while preserving ambiguous GSTINs',()=>{
  const values=invoiceHints('Invoice No: ABC/12-3\nInvoice date 01-05-2026\nBill To: Sample Co\n05ABCDE1234F1Z5 07FGHIJ5678K1Z1\nTaxable value ₹1,000.00\nCGST @9% 90.00\nSGST: 90.00\nGrand total INR 1,180.00');
  assert.deepEqual(values.map(x=>x[1]),['ABC/12-3','01-05-2026','Sample Co','05ABCDE1234F1Z5','07FGHIJ5678K1Z1','1,000.00','90.00','90.00','1,180.00']);
  assert.deepEqual(invoiceHints(''),[]);
});
