// Bundled only in disconnected Vercel previews. No requests leave the browser.
export default async function review(config){
  const modules=['dashboard','clients','compliance','billing','finance','user_management'];
  const user={id:1,role:'OWNER',full_name:'Sandeep Chaudhary',designation:'Managing Director (MD)'};
  const now=new Date().toISOString();
  const paths={
    '/auth/me':user,
    '/users/1/permissions':{
      permissions:Object.fromEntries(modules.flatMap(m=>['view','create','edit'].map(a=>[m+'.'+a,true]))),
      module_roles:Object.fromEntries(modules.map(m=>[m,['OWNER']]))
    },
    '/users/':[user],
    '/erp/company/profile':{display_name:'DestinLane',legal_name:'DestinLane Allied Services Pvt Ltd'},
    '/erp/dashboard':{as_of:now.slice(0,10),generated_at:now,sections:{
      locations:{status:'ready',clients:[{company_name:'Example client · preview only',pincode:'110001'}]},
      billing:{status:'ready',issued_amount:0,issued_count:0,output_gst:0,unpaid_invoice_face_value:0,recent_invoices:[]},
      compliance:{status:'ready',overdue_corporate:0,reminders:[]}
    }},
    '/erp/clients':[{id:1,company_name:'Example client · preview only',pincode:'110001',category:'ONE_TIME',branch_region:'DELHI_NCR',is_active:true,site_count:0,active_contract_count:0,renewal_status:'NORMAL'}],
    '/erp/clients/options':{branches:[],staff:[],portal_accounts:[]},
    '/erp/billing/invoices':[],
    '/erp/accounts/recorded-invoices':[],
    '/erp/accounts':{},
    '/erp/compliance':{corporate:[],employee_documents:[]},
    '/erp/compliance/reminders':{choices:{GST:[user],Compliance:[user],Invoices:[user]},rules:[],history:[],template:'Preview only. No email will be sent.'}
  };
  if(config.method!=='get'||!Object.hasOwn(paths,config.url)){
    const error=new Error('Review only');
    error.response={status:403,data:{detail:'Review only. This action is disabled.'}};
    throw error;
  }
  return {config,data:paths[config.url],headers:{},status:200,statusText:'OK'};
}
