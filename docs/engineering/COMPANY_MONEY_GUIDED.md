# Company Money guided workflow

The designated MD reviews opening balances, issued sales and receipts before posting. Existing setup locks serialize writes. Invoice revisions reject stale commands. INVOICE_SALE and INVOICE_RECEIPT accounting audit events reference the invoice ID and voucher ID. Preserve them with the journals. Reversals remove their effective allocation and recompute clearance. Billing exposes only the remaining amount. No initial ledger data is written on deployment.

Validation used disposable PostgreSQL and synthetic browser data, including opening mismatch, HR denial, partial payment, TDS, stale retry, excess allocation, reversal, duplicate CSV import and monthly movements. No live bank export or authenticated production posting was used. The Axis adapter covers a header-based CSV layout. Tax summaries are ledger movements only. No filing or bank connection is configured.

Release from main after tests. Verify production assets and authentication barriers. If rolled back to bbe2d21, pause invoice edits and new receipts until linked allocations are supported again. Retain posted journals and audit events.
