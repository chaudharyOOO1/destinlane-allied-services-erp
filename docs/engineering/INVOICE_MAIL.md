# Invoice issue and email history

Billing editors can issue pending drafts from the list or details. The existing SENT enum means issued. No mail or payment is inferred from it. Issuance retains the invoice number, issue date, due date and branch. Save the PDF in the preview and close it.

Select Send to customer, review the address and draft, open your mail app and attach the PDF. After sending, choose I sent the invoice. Use Send reminder and confirm the same way for each follow-up. Expand Already sent to customer to see confirmations. These are operator records, not provider delivery receipts. The ERP stores the recipient, user, time and message type. Draft edits are temporary. If a save is interrupted, refresh and inspect the history before confirming again.

Apply migration 0015 before serving the new billing API. Verify with the PostgreSQL billing and ODC tests and module workflow browser tests. The production build verifies table access restrictions before release. To recover, revert the application to 08ff76a while keeping the additive table and all invoice records. Recheck existing issued invoices before contacting customers.
