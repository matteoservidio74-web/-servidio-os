import { loadBusinessContext } from '../lib/business-context.js';
const BASE='https://rdxaxsosqiudklhvezuq.supabase.co', KEY='sb_publishable_abewBdHybtalh7RsfWbXUA_oOLebqMn';
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');res.setHeader('X-Content-Type-Options','nosniff');
 if(req.method!=='GET')return res.status(405).json({error:'Metodo non consentito'});
 const auth=String(req.headers.authorization||'');if(!auth.startsWith('Bearer '))return res.status(401).json({error:'Accedi a Servidio OS'});
 try{
 const u=await fetch(BASE+'/auth/v1/user',{headers:{apikey:KEY,Authorization:auth},cache:'no-store'});
 if(!u.ok)return res.status(401).json({error:'Sessione scaduta'});
 const user=await u.json();const year=Number(req.query.year||new Intl.DateTimeFormat('en',{timeZone:'Europe/Rome',year:'numeric'}).format(new Date()));
 if(!Number.isInteger(year)||year<2000||year>2100)return res.status(400).json({error:'Anno non valido'});
 const s=await loadBusinessContext({base:BASE,key:KEY,token:auth.slice(7),userId:user.id,year});
 if(!s.companies.length)return res.status(403).json({error:'Accesso amministrativo finanziario necessario'});
 return res.status(200).json({year:s.year,as_of:s.as_of,companies:s.companies.map(c=>({name:c.name,workspace_id:c.workspace_id,missing:c.missing,summary:c.summary,clients:c.data.clients,estimates:c.data.estimates,sites:c.data.sites,schedule:c.data.company_schedule,tasks:c.data.worker_tasks,materials:c.data.material_requests,photos:c.data.photo_records,documents:c.data.estimate_documents,costs:c.data.cost_entries,receipts:c.data.cash_receipts,invoices:c.data.invoices,hours:c.data.time_entries,labor:c.data.site_labor_adjustments,deadlines:c.data.deadlines}))});
 }catch{return res.status(503).json({error:'Dati temporaneamente non disponibili: riprova'});}
}
