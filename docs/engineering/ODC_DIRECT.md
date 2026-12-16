# ODC and manual invoice drafts

This update uses the existing commercial profile JSON and the invoice columns from migration 0013. No new migration is needed. ODC jobs use one service date, headcount, names, an acting branch and an optional per-person rate. The billing selector returns counts without names. The invoice reference ODC-{contract id} and a row lock prevent repeat generation. A manual draft uses a user-supplied unique reference. Manual references do not prevent billing the same work under different numbers.

The test suite covers entry, branch validation, headcount, zero employee records, server pricing, GST, duplicate submissions and print preview. Use generated local fixtures only. No live invoice is needed. If rolling back, suspend ODC edits first because older readers do not understand the odc profile field. Retain existing invoices and history.

## Direct daily counts before migration 0014

POST /erp/billing/odc accepts a client, acting branch, optional description, GST treatment and daily rows of date, headcount and rate. It saves a single draft using the existing invoice columns. Notes retain the dated breakdown for printing. No migration is needed. Credit days come from the client. Without terms the due date is the later of issue date and final service day.

An invoice reference derived from the client, branch, description and sorted daily quantities and prices prevents identical retries. It does not detect partially overlapping periods or other billing workflows. Review existing invoices before entering the same services. The older job flow remains available. Rollback leaves daily invoices readable using their saved notes.

## Daily deployment records from migration 0014

Apply 0014 before the API rollout. It permits undated ODC rates while retaining date checks on regular agreements. The new row-level security enabled table stores daily quantities, rates and optional names in the same transaction as the invoice. Browser roles have no direct access. A billing-authorized summary request retrieves names separately. The invoice list returns only dates, quantities and rates. Previously generated invoices retain their original notes. No personnel data is inferred for historic invoices.

Use the active contract version, client and acting branch when billing saved rates. Contract and service date are jointly unique. Standalone invoices retain the existing identical retry check. Test using disposable PostgreSQL and simulated browser fixtures. On rollback retain the table and avoid editing undated agreements in older versions. No production invoice creation is needed for verification.
