# One-day work and acting branches

Client creation and edits require a name and a configured branch. GSTIN is stored as SQL NULL when absent. Draft agreements support incomplete dates and generated internal references. Operational attendance checks remain in place. See the [office guide](../user-guides/ERP_WORKSPACE.md) for billing rules.

Apply Alembic 0013 or the corresponding Supabase migration before releasing the API and office frontend. Back up first. No live database was changed. The migration retains existing invoice dates, financial amounts and history. Review clients without a branch in Client Master. A NOT VALID database check covers new writes without inventing historical assignments. Validate client_branch_required after old records are corrected. Legacy automatic invoices take the matching site's current branch when available. Verify historical transfers and review unassigned invoices against source records. New invoices retain the branch at generation time. Branch filters separate reporting within existing billing permissions. They do not restrict account access to one branch.

Tested using generated data in disposable PostgreSQL databases, including fresh and repeated upgrade, client and site setup, attendance through invoice, GST selection, duplicate prevention, branch changes and saved terms. Office build, lint with existing warnings and module workflow browser tests ran locally. Real-device attendance, statutory approval and production migration remain unverified.

For recovery, pause invoice writes and retain the migrated schema and audit trail. Review undated drafts and null terms before reverting readers. Do not roll back to a generator that ignores service dates while daily drafts exist.
