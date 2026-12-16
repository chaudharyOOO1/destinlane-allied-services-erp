# ODC and manual invoice drafts

This update uses the existing commercial profile JSON and the invoice columns from migration 0013. No new migration is needed. ODC jobs use one service date, headcount, names, an acting branch and an optional per-person rate. The billing selector returns counts without names. The invoice reference ODC-{contract id} and a row lock prevent repeat generation. A manual draft uses a user-supplied unique reference. Manual references do not prevent billing the same work under different numbers.

The test suite covers entry, branch validation, headcount, zero employee records, server pricing, GST, duplicate submissions and print preview. Use generated local fixtures only. No live invoice is needed. If rolling back, suspend ODC edits first because older readers do not understand the odc profile field. Retain existing invoices and history.
