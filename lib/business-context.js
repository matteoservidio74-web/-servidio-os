// Read-only management context; the signed-in user's token and existing RLS are used.
const PAGE=500, MAX=5000;
const EUR=n=>new Intl.NumberFormat('it-IT',{style:'currency',currency:'EUR'}).format(n/100);
const cents=v=>{if(v===null||v===undefined||v==='')return 0;const n=Number(v);return Number.isFinite(n)?Math.round(n*100):0};
const total=(rows,key)=>rows.reduce((s,r)=>s+cents(r[key]),0);
const open=r=>!['completed','archived','cancelled','done','canceled'].includes(r.status);
const dateIn=(v,y)=>typeof v==='string'&&v.slice(0,4)===String(y);
const validYear=y=>Number.isInteger(y)&&y>=2000&&y<=2100;
export function requestedYear(input,now=new Date()){
 const y=String(input||'').match(/\b(20\d{2})\b/);return y?Number(y[1]):Number(new Intl.DateTimeFormat('en',{timeZone:'Europe/Rome',year:'numeric'}).format(now));
}
export function localDay(now=new Date()){
 return new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Rome',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
}
export function rankSites(sites,materials,reports,today){
 return sites.filter(s=>open(s)&&!s.deleted_at).map(s=>{
 const reasons=[];let score=0,blocked=false;
 const due=s.planned_end_date;
 if(due&&due<today){score+=80;reasons.push('Termine pianificato superato')}
 else if(due){const days=(Date.parse(due)-Date.parse(today))/86400000;if(days<=7){score+=50;reasons.push('Termine entro sette giorni')}}
 if(s.status==='active'){score+=25;reasons.push('Lavoro in corso')}
 if(s.status==='planned'&&s.planned_start_date&&s.planned_start_date<=today){score+=25;reasons.push('Inizio previsto raggiunto')}
 if(s.status==='paused'){blocked=true;reasons.push('Cantiere sospeso')}
 const requests=materials.filter(m=>m.site_id===s.id&&['requested','purchased'].includes(m.status));
 if(requests.length){blocked=true;reasons.push(requests.length+' richieste materiali da verificare')}
 const blockers=reports.filter(r=>r.site_id===s.id&&!r.resolved_at&&r.action_required&&r.blockers);
 if(blockers.length){blocked=true;reasons.push('Criticità operative da verificare')}
 if(!reasons.length)reasons.push('Verificare data, disponibilità e avanzamento');
 return {site_id:s.id,cliente:s.client_name||s.name,stato:s.status,termine:due,score,blocked,reasons};
 }).sort((a,b)=>b.score-a.score||String(a.cliente).localeCompare(String(b.cliente),'it'));
}
export function summarize(d,year,today){
 const invoices=d.invoices.filter(r=>dateIn(r.issue_date,year));
 const receipts=d.cash_receipts.filter(r=>dateIn(r.received_date,year));
 const costs=d.cost_entries.filter(r=>dateIn(r.entry_date,year));
 const unpaidCosts=d.cost_entries.filter(r=>!r.paid);
 const unknownCosts=d.cost_entries.filter(r=>!r.entry_date);
 const groups=Object.create(null);
 for(const r of costs){const key=r.category||'non classificato';const g=groups[key]||(groups[key]={registrato:0,pagato:0,da_pagare:0});g.registrato+=cents(r.amount);g[r.paid?'pagato':'da_pagare']+=cents(r.amount)}
 const finance={
 anno:year,fatture_emesse_centesimi:total(invoices,'amount'),
 incassi_con_data_confermata_centesimi:total(receipts.filter(r=>r.date_confirmed),'amount'),
 incassi_con_data_da_verificare_centesimi:total(receipts.filter(r=>!r.date_confirmed),'amount'),
 incassi_senza_fattura_associata_centesimi:total(receipts.filter(r=>!r.invoice_id),'amount'),
 fatture_residue_tutti_gli_anni_centesimi:d.invoices.reduce((s,r)=>s+Math.max(0,cents(r.amount)-cents(r.collected_amount)),0),
 costi_con_data_centesimi:total(costs,'amount'),costi_pagati_con_data_centesimi:total(costs.filter(r=>r.paid),'amount'),
 costi_aperti_tutti_gli_anni_centesimi:total(unpaidCosts,'amount'),costi_senza_data_centesimi:total(unknownCosts,'amount'),
 categorie_centesimi:groups,
 nota:'Incassi e fatture non si sommano. Costi registrati non equivalgono a tutti i costi: ore e rettifiche manodopera sono separati e possono sovrapporsi. Nessun utile fiscale calcolato.'};
 return {finance,priorities:rankSites(d.sites,d.material_requests,d.site_reports,today),
 counts:{clients:d.clients.length,estimates:d.estimates.length,photos:d.photo_records.length,sites:d.sites.length},
 invoices:invoices.slice().sort((a,b)=>String(a.number).localeCompare(String(b.number),'it',{numeric:true})).map(r=>({...r,residuo_centesimi:Math.max(0,cents(r.amount)-cents(r.collected_amount))}))};
}
const fields={
 sites:'id,name,client_name,client_id,location,status,contract_value,invoiced_amount,collected_amount,data_completeness,planned_start_date,planned_end_date,estimated_workdays,deleted_at,notes',
 clients:'id,display_name,legal_name,phone,email,location,notes',
 estimates:'id,client_id,client_name,title,status,estimated_value,visit_date,converted_site_id,description,notes,location',
 invoices:'id,site_id,client_id,number,issue_date,customer_name,amount,collected_amount,status',
 cash_receipts:'id,site_id,invoice_id,amount,fiscal_year,received_date,date_confirmed,receipt_type,invoice_required',
 cost_entries:'id,site_id,category,description,amount,paid,entry_date,due_date',
 time_entries:'id,site_id,worker_name_snapshot,work_date,hours,payable_hours,hourly_cost,cost_amount_override,payment_status,is_payable',
 site_labor_adjustments:'id,site_id,worker_name,period_label,hours,amount,paid',
 company_schedule:'id,site_id,schedule_date,scheduled_at,title,notes,status,metadata',
 worker_tasks:'id,site_id,assigned_to,title,priority,due_date,status,scheduled_at,participant_ids,instructions,worker_note',
 material_requests:'id,site_id,item,quantity,unit,status,supplier,priority,note',
 site_reports:'id,site_id,report_date,blockers,action_required,resolved_at,progress_stage,remaining_time',
 photo_records:'id,site_id,caption,created_at',
 pricebook_items:'id,category,name,unit,price,active',
 deadlines:'id,category,title,due_date,amount_due,amount_paid,status,priority',
 equipment_assets:'id,name,current_site_id,location_kind,location_note',
 memory_entries:'id,kind,subject,content,importance,event_at',
 estimate_documents:'id,estimate_id,client_id,invoice_id,file_name,document_type,created_at'
};
const financeTables=new Set(['invoices','cash_receipts','cost_entries','time_entries','site_labor_adjustments','deadlines']);
async function readAll(base,key,token,table,params,fetcher){
 const rows=[];
 for(let offset=0;offset<MAX;offset+=PAGE){
 const q=new URLSearchParams(params);q.set('limit',String(PAGE));q.set('offset',String(offset));
 const res=await fetcher(base+'/rest/v1/'+table+'?'+q,{headers:{apikey:key,Authorization:'Bearer '+token},cache:'no-store'});
 if(!res.ok)throw new Error('read_'+table+'_'+res.status);
 const page=await res.json();if(!Array.isArray(page))throw new Error('invalid_'+table);
 rows.push(...page);if(page.length<PAGE)return {rows,complete:true};
 }return {rows,complete:false};
}
export async function loadBusinessContext({base,key,token,userId,year,now=new Date(),fetcher=fetch}){
 if(!validYear(year))throw new Error('invalid_year');
 const members=await readAll(base,key,token,'workspace_members',{select:'workspace_id,role,can_view_finance',user_id:'eq.'+userId,order:'workspace_id.asc'},fetcher);
 const authorized=members.rows.filter(m=>m.role==='owner'||(m.role==='admin'&&m.can_view_finance===true));
 const companies=await Promise.all(authorized.map(async m=>{
 const ws=await readAll(base,key,token,'workspaces',{select:'id,name,active',id:'eq.'+m.workspace_id,order:'id.asc'},fetcher);
 if(!ws.rows[0]?.active)return null;
 const data={},missing=[];
 const financeAllowed=m.role==='owner'||m.can_view_finance===true;
 await Promise.all(Object.entries(fields).map(async([table,select])=>{
 if(!financeAllowed&&financeTables.has(table)){data[table]=[];missing.push(table+': accesso non autorizzato');return}
 try{
 const result=await readAll(base,key,token,table,{select,workspace_id:'eq.'+m.workspace_id,order:'id.asc'},fetcher);
 data[table]=result.rows;if(!result.complete)missing.push(table+': limite raggiunto');
 }catch{data[table]=[];missing.push(table+': lettura non riuscita')}
 }));
 const summary=summarize(data,year,localDay(now));
 if(!financeAllowed){summary.finance=null;summary.invoices=[]}
 else if(missing.some(x=>financeTables.has(x.split(':')[0])))summary.finance={...summary.finance,parziale:true};
 return {workspace_id:m.workspace_id,name:ws.rows[0].name,financeAllowed,missing,summary,data};
 }));
 return {year,as_of:now.toISOString(),companies:companies.filter(Boolean),note:'Dati gestionali registrati, non estratto bancario. Ogni azienda separata. Fonti mancanti non sono zeri reali.'};
}
export function contextForModel(snapshot,input){
 const contact=/\b(client[ei]|telefono|email|e-mail|contatt\w*|whatsapp|anagrafica)/i.test(input);
 return {...snapshot,companies:snapshot.companies.map(c=>{
 const d=c.data,byRecent=(rows,key)=>rows.slice().sort((a,b)=>String(b[key]||'').localeCompare(String(a[key]||''))).slice(0,80);
 return {...c,data:{
 sites:d.sites,clients:d.clients.map(x=>contact?x:{id:x.id,display_name:x.display_name,legal_name:x.legal_name,location:x.location}),
 estimates:d.estimates, invoices:c.summary.invoices.slice(0,200),cash_receipts:byRecent(d.cash_receipts,'received_date'),
 cost_entries:byRecent(d.cost_entries,'entry_date'),time_entries:byRecent(d.time_entries,'work_date'),
 site_labor_adjustments:byRecent(d.site_labor_adjustments,'period_label'),
 company_schedule:d.company_schedule.filter(x=>x.schedule_date>=snapshot.as_of.slice(0,10)).slice(0,100),
 worker_tasks:d.worker_tasks.filter(open),material_requests:d.material_requests.filter(open),
 site_reports:byRecent(d.site_reports,'report_date'),photo_records:byRecent(d.photo_records,'created_at'),
 pricebook_items:d.pricebook_items.filter(x=>x.active),deadlines:d.deadlines.filter(open),equipment_assets:d.equipment_assets,
 memory_entries:d.memory_entries.slice(0,50),estimate_documents:d.estimate_documents.slice(0,100)
 },detail_note:'Dettagli recenti limitati; usare riepiloghi integrali solo dove non parziali. Foto: metadati, non analisi visiva.'}
 })};
}
export function overviewText(s){
 return s.companies.map(c=>{
 const f=c.summary.finance;
 const lines=[c.name+' — '+s.year, f?.parziale?'Riepilogo finanziario parziale: non usare i totali come completi.':f?'Fatture emesse: '+EUR(f.fatture_emesse_centesimi)+'; incassi confermati: '+EUR(f.incassi_con_data_confermata_centesimi)+'; costi registrati con data: '+EUR(f.costi_con_data_centesimi):'Dati finanziari non autorizzati'];
 if(f&&!f.parziale)lines.push('Incassi senza fattura associata: '+EUR(f.incassi_senza_fattura_associata_centesimi)+' (da riconciliare); fatture residue di tutti gli anni: '+EUR(f.fatture_residue_tutti_gli_anni_centesimi));
 lines.push('Priorità da verificare: '+(c.summary.priorities.slice(0,5).map(x=>x.cliente+' — '+x.reasons.join(', ')).join('; ')||'nessun cantiere aperto registrato'));
 if(c.missing.length)lines.push('Dati parziali: '+c.missing.join('; '));
 lines.push('I costi non includono necessariamente tutta la manodopera. Non è un bilancio fiscale.');
 return lines.join('\n');
 }).join('\n\n')||'Nessuna azienda autorizzata.';
}
