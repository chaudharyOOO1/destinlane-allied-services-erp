"""Normalize Axis Bank statement exports with a transaction date and running balance."""
import csv
import hashlib
import io
import re
from datetime import datetime
from decimal import Decimal, InvalidOperation
from fastapi import HTTPException


def normalize(content):
    def key(value):
        return re.sub('[^a-z]','',value.lower())

    def amount(value):
        raw=value.strip()
        if raw in ('','-'):
            return '0.00'
        if not re.fullmatch(r'-?(?:\d+|\d{1,3}(?:,\d\d)*,\d{3})(?:\.\d{1,2})?',raw):
            raise ValueError()
        return format(Decimal(raw.replace(',','')),'.2f')

    stream=io.StringIO(content)
    rows=csv.reader(stream,strict=True)
    fields=[{'trandate','transactiondate','txndate','date'},{'particulars','narration','description'},
            {'debit','debitamount','withdrawal','withdrawalamt','withdrawals'},
            {'credit','creditamount','deposit','depositamt','deposits'},
            {'balance','runningbalance','balanceinr'},{'chqno','chequeno','reference','referenceno','chqrefno'}]
    for index,row in enumerate(rows):
        if index>40 or 'statement_id' in row:
            return content
        columns=[next((i for i,x in enumerate(row) if key(x) in names),None) for names in fields]
        if None not in columns[:5]:
            break
    else:
        return content
    output=io.StringIO()
    writer=csv.writer(output)
    writer.writerow(['statement_id','date','reference','description','debit','credit'])
    for line,values in enumerate(rows,index+2):
        if not any(x.strip() for x in values):
            continue
        try:
            if len(values)!=len(row):
                raise ValueError()
            day,description,debit,credit,balance,ref=[values[i].strip() if i is not None else '' for i in columns]
            day=datetime.strptime(day.replace('-','/'),'%d/%m/%Y').date().isoformat()
            if not balance or balance=='-':
                raise ValueError()
            amounts=[amount(v) for v in (debit,credit,balance)]
            signature=repr([day,ref,description,*amounts]).encode()
            writer.writerow(['AXIS-'+hashlib.sha256(signature).hexdigest(),day,ref,description,*amounts[:2]])
        except (ValueError,InvalidOperation,IndexError):
            raise HTTPException(422,f'Check Axis statement row {line}. Use DD/MM/YYYY and remove summary rows.') from None
    return output.getvalue()
