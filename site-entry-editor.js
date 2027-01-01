/* Editors shared by the job sheet and the shopping lists. */
window.ServidioSiteEditor = function ({S, sb, esc, money, load, render, toast, pageError}) {
  const panel = document.querySelector('#site-entry-editor');
  const field = (key, label, type = 'text', options = {}) => ({key, label, type, ...options});
  const amount = (key, label, options) => field(key, label, 'number', {min: 0, step: '.01', ...options});
  const required = {required: true};
  const costCategories={materials:'Materiali',labor:'Operai',subcontract:'Subappalti',fuel:'Carburante',meal:'Pranzo',travel:'Trasferta / sopralluogo',general:'Generale',extra:'Extra'};
  const text = (key, label) => field(key, label, 'textarea');
  const typeNames = {material:'materiale', cost:'spesa', hour:'ore lavorate', adjustment:'costo operaio', receipt:'incasso', invoice:'dati fattura', estimate:'dati preventivo', forecast:'previsione', site:'dati cantiere', dates:'date del cantiere'};
  const definitions = {
    material: ['materials','material_requests',[field('item','Materiale','text',required),amount('quantity','Quantità'),field('unit','Unità'),text('note','Nota')]],
    cost: ['costs','cost_entries',[field('description','Descrizione'),field('category','Categoria','select',{choices:costCategories}),amount('amount','Importo (€)',required),field('entry_date','Data','date',required),field('due_date','Scadenza','date')]],
    hour: ['hours','time_entries',[field('worker_name_snapshot','Nome operaio / squadra'),field('work_date','Data','date',required),amount('hours','Ore lavorate',{min:0.01,max:24,required:true}),amount('payable_hours','Ore retribuite',{min:0.01,max:24}),amount('hourly_cost','Tariffa oraria (€)'),amount('cost_amount_override','Prezzo fisso (€)'),text('note','Nota')]],
    adjustment: ['laborAdjustments','site_labor_adjustments',[field('worker_name','Nome operaio','text',required),field('period_label','Periodo'),amount('hours','Ore'),amount('amount','Importo (€)',required),text('note','Nota')]],
    receipt: ['receipts','cash_receipts',[amount('amount','Importo ricevuto (€)',required),field('received_date','Data incasso','date'),field('receipt_type','Tipo','select',{choices:{advance:'Acconto',balance:'Saldo',other:'Altro'}}),text('note','Nota')]],
    invoice: ['invoices','invoices',[field('number','Numero'),field('customer_name','Cliente'),field('issue_date','Data di emissione','date'),amount('amount','Totale fattura (€)',required),text('notes','Note')]],
    estimate: ['estimates','estimates',[field('title','Titolo'),field('client_name','Cliente'),amount('estimated_value','Valore preventivo (€)'),text('notes','Note')]],
    forecast: ['items','personal_items',[field('title','Descrizione','text',required),amount('amount','Importo previsto (€)',required),text('details','Dettagli')]],
    site: ['sites','sites',[field('name','Nome cantiere','text',required),field('client_name','Cliente'),field('location','Indirizzo'),amount('contract_value','Valore complessivo dei lavori (€)',required),field('data_completeness','Completezza della scheda','select',{choices:{partial:'Da completare',complete:'Completa'}})]],
    dates: ['sites','sites',[field('planned_start_date','Inizio previsto','date'),field('planned_end_date','Fine prevista','date'),amount('estimated_workdays','Giorni di lavoro previsti',{min:1,step:1})]]
  };
  function editButton(kind,id) {
    return id ? '<button class="secondary" type="button" data-id="'+esc(id)+'" onclick="appSiteEditRecord(\''+kind+'\',this.dataset.id)">Modifica</button>' : '';
  }
  function controls(kind,id) { return '<div class="mini-actions">'+editButton(kind,id)+'</div>'; }
  function fieldHtml(f,row) {
    const value = row[f.key] ?? '';
    const attributes = ' name="'+f.key+'"'+(f.required?' required':'')+
      ['min','max','step','maxlength'].filter(k=>f[k]!=null).map(k=>' '+k+'="'+esc(f[k])+'"').join('');
    let control;
    if(f.type==='select')control='<select'+attributes+'>'+Object.entries(Object.hasOwn(f.choices,value)?f.choices:{[value]:value||'Da definire',...f.choices}).map(([v,label])=>'<option value="'+esc(v)+'"'+(v===String(value)?' selected':'')+'>'+esc(label)+'</option>').join('')+'</select>';
    else if(f.type==='textarea')control='<textarea rows="3"'+attributes+'>'+esc(value)+'</textarea>';
    else control='<input type="'+f.type+'"'+attributes+' value="'+esc(value)+'">';
    return '<label>'+esc(f.label)+control+'</label>';
  }
  async function refresh(wid,after) {
    if(S.workspace!==wid)return;
    try{await load();if(S.workspace===wid){render();await after?.()}}
    catch(e){pageError(Error('Modifica salvata. Ricarica la pagina per aggiornare la scheda.'))}
  }
  function edit(title,fields,row,save,after) {
    if(panel.open)return;
    const wid=S.workspace;
    panel.innerHTML='<header class="notebook-head"><h2 id="site-edit-title">'+esc(title)+'</h2></header><form class="form"><fieldset>'+
      fields.map(f=>fieldHtml(f,row)).join('')+'<div class="mini-actions"><button type="submit" class="primary">Salva modifiche</button><button type="button" class="secondary" data-cancel>Annulla</button></div></fieldset><p role="status"></p></form>';
    const form=panel.querySelector('form'),group=form.querySelector('fieldset'),msg=form.querySelector('[role=status]');
    form.querySelector('[data-cancel]').onclick=()=>panel.close();
    panel.oncancel=e=>{if(group.disabled)e.preventDefault()};
    form.onsubmit=async e=>{
      e.preventDefault();if(group.disabled||wid!==S.workspace)return;
      const changes={};
      for(const f of fields){
        const raw=form.elements.namedItem(f.key).value.trim();
        if(f.required&&!raw){msg.textContent='Compila il campo '+f.label+'.';form.elements.namedItem(f.key).focus();return}
        let value=raw===''?null:f.type==='number'?Number(raw):raw;
        if(f.type==='number'&&value!==null&&(!Number.isFinite(value)||value<f.min||value>f.max)){msg.textContent='Controlla il campo '+f.label+'.';return}
        if(String(value??'')!==String(row[f.key]??''))changes[f.key]=value;
      }
      if(!Object.keys(changes).length){panel.close();return}
      group.disabled=true;msg.textContent='Salvataggio…';
      try{
        await save(changes);panel.close();await refresh(wid,after);toast('Modifiche salvate');
      }catch(error){msg.textContent=error.message||'Salvataggio non riuscito.'}
      finally{group.disabled=false}
    };
    panel.showModal();
  }
  // Match the edited values and the original site, so a stale form cannot overwrite another edit.
  async function write(table,row,changes,wid,expected={},scope={}) {
    let q=sb.from(table).update(changes).eq('id',row.id).eq('workspace_id',wid);
    const previous={...scope,...expected};
    for(const key of Object.keys(changes))if(Object.hasOwn(row,key))previous[key]=row[key];
    for(const [key,value] of Object.entries(previous)){
      if(value==null)q=q.is(key,null);
      else if(typeof value==='object')q=q.filter(key,'eq',JSON.stringify(value));
      else q=q.eq(key,value);
    }
    const {data,error}=await q.select('id').maybeSingle();
    if(error)throw error;
    if(!data)throw Error('La voce è cambiata o non è più disponibile. Ricarica la scheda prima di riprovare.');
  }
  function editMaterial(row,after) {
    const wid=S.workspace;
    edit('Modifica materiale',definitions.material[2],row,
      changes=>write('material_requests',row,changes,wid,{status:row.status,site_id:row.site_id}),after);
  }
  window.appSiteEditRecord=(kind,id)=>{
    const def=definitions[kind],wid=S.workspace,siteId=S.siteDetailId;
    if(!def||S.loading)return;
    const [list,table,fields]=def,row=S[list].find(x=>x.id===id);
    if(!row)return;
    if(kind==='material'){editMaterial(row);return}
    const scope=table==='sites'?{deleted_at:null}:kind==='estimate'?{converted_site_id:siteId}:{site_id:siteId};
    if(table==='sites'?id!==siteId:row[kind==='estimate'?'converted_site_id':'site_id']!==siteId)return;
    if(kind==='forecast')Object.assign(scope,{user_id:S.user.id,status:row.status});
    const job=S.sites.find(s=>s.id===siteId);
    let visibleFields=fields;
    if(kind==='receipt'){
      const choices=Object.fromEntries(S.invoices.filter(x=>x.id===row.invoice_id||(!['draft','cancelled'].includes(x.status)&&(!x.site_id||x.site_id===siteId))).map(x=>[x.id,[x.number,x.customer_name,money(x.amount)].filter(Boolean).join(' · ')]));
      visibleFields=[...fields,field('billing','Fatturazione','select',{choices:{unbilled:'Non fatturato',pending:'Da fatturare',...choices}})];
    }
    const initial=kind==='receipt'?{...row,billing:row.invoice_id||(row.invoice_required?'pending':'unbilled')}:row;
    edit('Modifica '+typeNames[kind],visibleFields,initial,async changes=>{
      const next={...row,...changes};
      if(kind==='dates'&&next.planned_start_date&&next.planned_end_date&&next.planned_end_date<next.planned_start_date)throw Error('La fine deve essere successiva o uguale all’inizio.');
      if(kind==='receipt'){
        if(Object.hasOwn(changes,'billing')){
          changes.invoice_required=changes.billing!=='unbilled';
          changes.invoice_id=['pending','unbilled'].includes(changes.billing)?null:changes.billing;
          delete changes.billing;
        }
        if(Object.hasOwn(changes,'received_date')){
          changes.date_confirmed=!!next.received_date;
          if(next.received_date)changes.fiscal_year=Number(next.received_date.slice(0,4));
        }
        const total=S.receipts.filter(r=>r.site_id===siteId).reduce((sum,r)=>sum+Math.round(r.amount*100),0);
        if(total!==Math.round(Number(job.collected_amount||0)*100)){
          const recalculated=(total+Math.round(next.amount*100)-Math.round(row.amount*100))/100;
          if(!confirm('Salvando questa ricevuta, l’incassato in scheda verrà ricalcolato da '+money(job.collected_amount)+' a '+money(recalculated)+' sulla base delle ricevute. Confermi?'))throw Error('Modifica annullata.');
        }
      }
      if(kind==='site'&&Object.hasOwn(changes,'contract_value')){
        if(changes.contract_value*100<(row.work_extras||[]).filter(x=>x.status==='approved').reduce((n,x)=>n+x.cents,0))throw Error('Il valore deve comprendere tutti gli extra approvati.');
      }
      await write(table,row,changes,wid,{},scope);
    });
  };
  window.appSiteCostPaid=async (id,input)=>{
    const row=S.costs.find(x=>x.id===id&&x.site_id===S.siteDetailId),wid=S.workspace;
    if(!row)return;
    input.disabled=true;
    try{await write('cost_entries',row,{paid:input.checked},wid,{site_id:row.site_id});await refresh(wid)}
    catch(e){input.checked=!!row.paid;pageError(e)}
    finally{input.disabled=false}
  };
  function operationBlock(notes) {
    return /(^=== LAVORAZIONI OPERATIVE [^\r\n]* ===\r?\n)([\s\S]*?)(?=^=== FINE LAVORAZIONI OPERATIVE ===)/m.exec(notes||'');
  }
  function operationParts(line) {
    const parts=/^(\s*(?:\d+\.\s*)?)(\[x\]\s+)?(.*)$/i.exec(line);
    return {prefix:parts[1],done:!!parts[2],title:parts[3]};
  }
  function operations(job) {
    const block=operationBlock(job.notes);
    if(!block)return '';
    return block[2].split(/\r?\n/).map((line,i)=>{
      if(!line.trim())return '';
      const {done,title}=operationParts(line);
      return '<div class="item"><div class="eventbody"><label class="site-task"><input type="checkbox" '+(done?'checked ':'')+'onchange="appSiteOperation('+i+',\'toggle\',this)"><span>'+esc(title)+'</span></label><div class="mini-actions"><button type="button" onclick="appSiteOperation('+i+',\'edit\',this)">Modifica</button><button type="button" onclick="appSiteOperation('+i+',\'remove\',this)">Elimina</button></div></div></div>';
    }).join('');
  }
  window.appSiteOperation=async (i,action,control)=>{
    const job=S.sites.find(s=>s.id===S.siteDetailId),wid=S.workspace,block=operationBlock(job?.notes);
    if(!block||!Number.isInteger(i))return;
    const separator=block[2].includes('\r\n')?'\r\n':'\n',lines=block[2].split(/\r?\n/);
    if(!lines[i]?.trim())return;
    const part=operationParts(lines[i]);
    async function apply(title,done,remove=false) {
      const updated=lines.slice();
      if(remove)updated.splice(i,1);else updated[i]=part.prefix+(done?'[x] ':'')+title;
      const start=block.index+block[1].length;
      const notes=job.notes.slice(0,start)+updated.join(separator)+job.notes.slice(start+block[2].length);
      await write('sites',job,{notes},wid,{deleted_at:null});
    }
    if(action==='edit'){
      edit('Modifica lavorazione',[field('title','Lavorazione','text',required)],{title:part.title},c=>apply(c.title,part.done));return;
    }
    if(action==='remove'&&!confirm('Eliminare «'+part.title+'» dalle lavorazioni del cantiere?'))return;
    control.disabled=true;
    try{await apply(part.title,!part.done,action==='remove');await refresh(wid)}
    catch(e){if(action==='toggle')control.checked=part.done;pageError(e)}
    finally{control.disabled=false}
  };
  window.appEditExtra=id=>{
    const job=S.sites.find(s=>s.id===S.siteDetailId),wid=S.workspace;
    const extra=job?.work_extras?.find(x=>x.id===id);
    if(!extra)return;
    edit('Modifica lavorazione extra',[field('description','Lavorazione','text',{required:true,maxlength:500}),amount('price','Importo (€)',{required:true,min:.01})],
      {description:extra.description,price:extra.cents/100},async values=>{
        const cents=values.price==null?extra.cents:Math.round(values.price*100);
        if(!Number.isSafeInteger(cents)||cents>999999999999)throw Error('Controlla l’importo della lavorazione.');
        const replacement={...extra,cents,description:values.description??extra.description};
        const changes={work_extras:job.work_extras.map(x=>x.id===id?replacement:x)};
        const delta=extra.status==='approved'?cents-extra.cents:0;
        if(delta){
          if(!confirm('Aggiornare il valore del cantiere e il saldo di '+money(delta/100)+'?'))throw Error('Modifica annullata.');
          changes.contract_value=(Math.round(job.contract_value*100)+delta)/100;
          if(changes.contract_value<0)throw Error('Controlla il valore del cantiere.');
          if(job.payment_plan?.length){
            const last=job.payment_plan.length-1,final=job.payment_plan[last].cents+delta;
            if(!Number.isSafeInteger(final)||final<=0)throw Error('Controlla l’importo dell’ultima rata prima di modificare l’extra.');
            changes.payment_plan=job.payment_plan.map((r,i)=>i===last?{...r,cents:final}:r);
          }
        }
        await write('sites',job,changes,wid,{deleted_at:null,...(delta?{payment_plan:job.payment_plan}: {})});
      });
  };
  return {controls,editButton,editMaterial,operations};
};
