# Using the DestinLane ERP workspace

Sign in with your existing login. The workspace displays your name, role and permitted modules; another account may see a different menu.

## Find your work

Use the left navigation, or **Search modules** / **Ctrl K** (Cmd K on Mac) to open a permitted module. On mobile, open the navigation button; Escape or Close returns to the page. **My Account** opens password/account settings; the account menu provides Sign out.

**Business overview** shows saved records available to your account. **Refresh overview** reloads the snapshot; its time is displayed at the bottom. There are no generated growth figures or assumed attendance percentages. Click a summary or **View records** to open its master. **Your workspaces** lists module purposes.

## Read the overview correctly

- Missing attendance means a scheduled shift without an attendance record. It is not automatically an absence or a present employee.
- Needs attention links to available attendance/compliance queues. “No listed exceptions” describes the loaded records only.
- Finance shows issued invoice values and GST on invoices. “Invoices not marked paid” is full invoice value based on status; it is not a part-payment-adjusted outstanding balance. Cash collections are unavailable until receipt allocation is implemented.
- GST differences are operational estimates. Use your accountant's reviewed tax records for filings/payments.
- Company Money remains the MD's posted bookkeeping, bank review and financial reporting workspace. Operational records are not silently posted into it.

A failed section says it could not load; it does not show zero. A failed refresh keeps the previous snapshot with a warning. Refresh or open the source module to retry.

## Create and review invoice drafts

1. In **Client Master**, enter the client name and choose an active company branch. No local employee or coordinator is needed. Leave unknown contact, tax and payment details blank. A blank credit period means unknown. Zero means due on the invoice date.
2. In **Site Master**, check the acting branch. For example, select Dehradun for work handled by Dehradun even when the client is registered elsewhere. The site defaults to the client's branch. Leave a draft agreement unlinked during deployment. GPS, shift, eligibility and attendance approvals still apply.
3. For automatic billing, link an active agreement covering the service date and set the site rate. A one-day job can start and end on the same date. Leave the new reference blank for an internal job number.
4. In **Billing & Invoices**, select the acting branch to see its totals and pending invoices. All branches gives a consolidated view. Select **Generate Client Invoice**, the client and a month, single day or custom period. The selected branch limits generation. Each site gets its own draft. Select the GST treatment with Accounts. A missing GSTIN does not establish exemption.
5. Review the saved due date. The server adds contract credit days to the issue date, falling back to client terms. If neither is known it keeps the later of issue date and service period end. Previously saved due dates stay unchanged.
6. The server uses verified completed attendance and effective rates. A generated invoice overlapping the requested dates skips that entire site. Select remaining uncovered dates separately. Review manual invoices separately before billing. Unpaid invoice totals include drafts and do not deduct partial receipts.

The existing generator applies a fixed 18%/regional split policy. Review draft tax and invoice details with Accounts before issue. Invoice statuses show saved records; there is no screen-only payment button. View/print the recorded invoice with company identity. Record genuine bookkeeping/payment separately through the authorised workflows.

## Recover from interruptions

If a save succeeded but the list could not refresh, keep the reference and refresh/reopen it; do not create it again. If the save response was lost, check existing records before retrying. No automatic retry sends financial or personnel changes twice.

If the account check cannot connect, use **Retry account check**. A temporary server outage does not automatically discard your login. An expired/revoked session requires signing in again. If a workspace cannot open, use **Reload workspace** and check whether any pending save already succeeded.

The navy/gold company identity is shared across the sign-in screen, navigation and invoice printouts. The official logo file can be installed in those shared placements when its downloadable original is supplied.

## ODC work without employee registration

Open **Billing & Invoices → ODC invoice**. Select the client and acting branch. Enter the service date, headcount and rate per person. Choose **+ Add day** for each additional date. The next date and prior rate are filled in for convenience. Enter the new count and edit the date or rate as needed. A single invoice can span months and appears under the earliest service month.

For example, 5 people at ₹800 on day one and 7 people at ₹800 on day two give 12 person-days and ₹9,600 before GST. Select GST treatment, save one draft and choose **View / print invoice**. No names, contracts, sites or employee records are required. For separate events with identical dates, counts and rates, give each event a distinct description.

### Saved ODC rates and actual deployment

In **Contracts & Rates → Add contract**, select **ODC · per-person rate**. Choose the client and branch, set the agreed rate per person, select **Active** and save. Dates, planned count and planned names are optional. Planned entries do not determine the invoice.

In **Billing & Invoices → ODC invoice**, select the client and the saved **ODC rate**. Confirm the branch and enter each day's actual count. Expand **Names for day** to enter any available names, one per line. Names can be fewer than the count. A contract can be reused on new dates. Each service date can be billed once for the same contract. Review the counts and names before saving.

Choose **View / print invoice** on the saved draft or the printer icon on an invoice. The standard invoice shows the billed quantities, rates, totals and amount in words. Choose **Deployment summary** for a separate printable day-by-day list of personnel. Names entered in the daily name fields appear only on this summary. Keep personal information out of the work description because it prints on the invoice.

For unrelated work use **Manual invoice**. Select a client and optionally a site. Enter a unique reference, service date, description, quantity, unit rate and GST. For a lump sum enter quantity 1. Review other invoices for the same work before saving. Due dates use the server's saved credit terms. A draft does not record payment.

### Company Money for the designated MD

1. Choose **Complete books setup** before creating vouchers or importing statements. Use the Axis Bank and cash balances immediately before your books start date. Enter actual paid-up capital, prior client and supplier balances, amounts owed to the director and retained earnings from reconciled records. Enter zero only where verified. Do not use retained earnings to force a match. Review before confirming. For existing records or additional accounts use **Advanced Accounting**.
2. Use **Client invoices** to select the acting branch and review a newly issued sale. Check the GST split before posting. Avoid duplicating balances already recorded manually or in opening figures. After posting, use **Record receipt** with the amount actually received, date, account, reference and verified customer TDS. This updates Billing. A partial collection leaves the remainder outstanding. Reverse mistaken receipts through Advanced Accounting before reversing a sale.
3. Under **Money Out** choose **Paid personally** for a business expense you funded. When repaid, use the company bank and settle Director reimbursements payable under the supplier/loan settlement option. This avoids a second expense. Account 2510 is created during guided setup.
4. **Bank Review** accepts UTF-8 Axis CSV with Tran Date, Particulars, Debit, Credit and Balance. Use DD/MM/YYYY and remove totals and footers. For other layouts use the supplied template. Match existing posted receipts before creating other transactions.
5. **GST & TDS** shows monthly net tax account movements. Verify rates, deductions, taxable supplies, input eligibility, adjustments and payments separately. Submit returns outside the ERP.
