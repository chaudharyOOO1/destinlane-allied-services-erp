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

### Previously saved ODC jobs

For the optional named job workflow, in **Contracts & Rates**, choose **Add contract** and set **Scope of work type** to **ODC**. Select the client and verify the acting branch. Enter the service date, number of people and one name per line. You can save an incomplete list as a draft. When the count matches the names, select **Active** and save. Enter the rate per person now or at billing. Use a separate job for each day. No employee, site roster, attendance or payroll record is created.

Open **Billing & Invoices → ODC invoice → Use a saved ODC job**. Select the job, confirm the rate and GST, and choose whether to print personnel names. Names stay off the invoice by default. Save the draft and choose **View / print invoice**. Each job can generate one draft. Verify the names, date and price first because invoiced jobs are locked.

For unrelated work use **Manual invoice**. Select a client and optionally a site. Enter a unique reference, service date, description, quantity, unit rate and GST. For a lump sum enter quantity 1. Review other invoices for the same work before saving. Due dates use the server's saved credit terms. A draft does not record payment.
