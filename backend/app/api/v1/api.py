from app.api.v1.endpoints import reminders
from app.api.v1.endpoints import gst_tracker
from app.api.v1.endpoints import invoice_records
from fastapi import APIRouter
from app.api.v1.endpoints import staff_payroll, company, company_documents, internal_staff, travel_expenses, md_accounting, md_transactions, dashboard
from app.api.v1.endpoints import auth,users,erp,employees,employee_documents,employee_workflow,client_master,site_master,control_center,roster_master,attendance_master,erp_controls,accounts_master,mobile_sync,recruitment,staff,contract_master,payroll,owner

api_router=APIRouter()
api_router.include_router(staff_payroll.router,prefix="/erp/payroll/staff-monthly",tags=["Staff Monthly Remuneration"])
api_router.include_router(dashboard.router,prefix="/erp/dashboard",tags=["Operational Dashboard"])
api_router.include_router(md_transactions.router,prefix="/erp/md-accounting",tags=["MD Everyday Records"])
api_router.include_router(md_accounting.router,prefix="/erp/md-accounting",tags=["MD Accounting & Bookkeeping"])
api_router.include_router(travel_expenses.router,prefix="/erp/travel-expenses",tags=["Travel Expenses"])
api_router.include_router(internal_staff.router,prefix="/erp/internal-staff",tags=["Internal Staff Master"])
api_router.include_router(company.router,prefix="/erp/company",tags=["Company Setup"])
api_router.include_router(company_documents.router,prefix="/erp/company/documents",tags=["Company Legal Documents"])
api_router.include_router(auth.router,prefix="/auth",tags=["Authentication"])
api_router.include_router(users.router,prefix="/users",tags=["Users"])
api_router.include_router(erp.router,prefix="/erp",tags=["Enterprise ERP"])
api_router.include_router(employees.router,prefix="/erp/employees",tags=["Employee Master"])
api_router.include_router(employee_documents.router,prefix="/erp/employees",tags=["Employee Documents"])
api_router.include_router(employee_workflow.router,prefix="/erp/employees/workflow",tags=["Employee Onboarding Workflow"])
api_router.include_router(recruitment.router,prefix="/erp/recruitment",tags=["Recruitment Pipeline"])
api_router.include_router(staff.router,prefix="/erp/staff",tags=["Staff Master"])
api_router.include_router(client_master.router,prefix="/erp/clients",tags=["Client Master"])
api_router.include_router(contract_master.router,prefix="/erp/contracts",tags=["Contract & Rate Master"])
api_router.include_router(site_master.router,prefix="/erp/sites",tags=["Site Master"])
api_router.include_router(control_center.router,prefix="/erp",tags=["ERP Controls"])
api_router.include_router(roster_master.router,prefix="/erp/rosters",tags=["Roster Master"])
api_router.include_router(attendance_master.router,prefix="/erp/attendance",tags=["Attendance Master"])
api_router.include_router(erp_controls.router,prefix="/erp",tags=["ERP Compliance & Controls"])
api_router.include_router(accounts_master.router,prefix="/erp",tags=["ERP Accounts Workflows"])
api_router.include_router(mobile_sync.router,prefix="/mobile",tags=["Mobile ERP Sync"])
api_router.include_router(payroll.router,prefix="/erp",tags=["Payroll & Billing Automation"])
api_router.include_router(owner.router,prefix="/owner",tags=["Owner Executive Command Center"])
api_router.include_router(invoice_records.router,prefix="/erp",tags=["Sales register"])
api_router.include_router(gst_tracker.router,prefix="/erp",tags=["GST calendar"])
api_router.include_router(reminders.router,prefix="/erp",tags=["Reminders"])
