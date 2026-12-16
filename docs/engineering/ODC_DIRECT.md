# ODC and manual invoice drafts

This update uses the existing commercial profile JSON and the invoice columns from migration 0013. No new migration is needed. ODC jobs use one service date, headcount, names, an acting branch and an optional per-person rate. The billing selector returns counts without names. The invoice reference ODC-{contract id} and a row lock prevent repeat generation. A manual draft uses a user-supplied unique reference. Manual references do not prevent billing the same work under different numbers.

The test suite covers entry, branch validation, headcount, zero employee records, server pricing, GST, duplicate submissions and print preview. Use generated local fixtures only. No live invoice is needed. If rolling back, suspend ODC edits first because older readers do not understand the odc profile field. Retain existing invoices and history.

## Direct daily counts

POST /erp/billing/odc accepts a client, acting branch, optional description, GST treatment and daily rows of date, headcount and rate. It saves a single draft using the existing invoice columns. Notes retain the dated breakdown for printing. No migration is needed. Credit days come from the client. Without terms the due date is the later of issue date and final service day.

An invoice reference derived from the client, branch, description and sorted daily quantities and prices prevents identical retries. It does not detect partially overlapping periods or other billing workflows. Review existing invoices before entering the same services. The older job flow remains available. Rollback leaves daily invoices readable using their saved notes.
