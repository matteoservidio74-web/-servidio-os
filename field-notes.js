/* Quick notebook. Shopping entries use the same material_requests as Programma. */
window.ServidioNotes = {
 bind({S,sb,esc,siteLabel,updateMaterial,onMaterialsChanged}) {
  const panel=document.querySelector('#field-notes');
  const get=selector=>panel.querySelector(selector);
  const fields='id,workspace_id,site_id,kind,body,revision,created_at';
  const materialFields='id,site_id,item,quantity,unit,note,status,priority,created_at';
  const pageSize=25;
  let workspace,editing,retry,rows=[],more=false,epoch=0,busy=false;
  const form=()=>get('form');
  const kind=()=>form().elements.kind.value;
  const destination=()=>form().elements.site_id.value||null;
  const date=value=>new Intl.DateTimeFormat('it-IT',{day:'numeric',month:'short',year:'numeric',timeZone:'Europe/Rome'}).format(new Date(value));
  const active=()=>panel.open&&S.workspace===workspace;

  function editorLabels() {
   const material=kind()==='material',measure=kind()==='measurement';
   get('[data-body-label]').textContent=material?'Materiali, uno per riga':measure?'Misure':'Annotazione';
   form().elements.body.placeholder=material?'4 tubetti di silicone bianco\n2 sacchi di rasante':measure?'Parete nord 3,20 × 2,70 m\nPorta 80 × 210 cm':'Scrivi qui il tuo appunto…';
   get('[type="submit"]').textContent=editing?'Salva modifiche':material?'Salva materiali':'Salva nota';
   get('[data-cancel-edit]').hidden=!editing;
   get('[value="material"]').disabled=!!editing;
  }
  function displayRows() {
   const material=kind()==='material';
   get('[data-list-title]').textContent=(material?'Da acquistare':'Annotazioni salvate')+(destination()?'':' · tutti i cantieri');
   get('[data-list]').innerHTML=rows.length?rows.map((row,i)=>{
    const label=material?'Materiale':row.kind==='measurement'?'Misure':'Appunto';
    const site=row.site_id?siteLabel(row.site_id):'Generale';
    const qty=material&&row.quantity!=null?[row.quantity,row.unit].filter(Boolean).join(' '):'';
    const auxiliary=[qty,material&&row.note].filter(Boolean).join(' · ');
    return `<article class="notebook-record">
      <small>${esc(label)} · ${esc(site)} · ${esc(date(row.created_at))}</small>
      <p>${esc(material?row.item:row.body)}</p>${auxiliary?'<p>'+esc(auxiliary)+'</p>':''}
      <button class="secondary" type="button" data-row="${i}">${material?'Segna acquistato':'Modifica'}</button>
    </article>`;
   }).join(''):'<p class="muted">'+(material?'Nessun materiale da acquistare.':'Nessuna annotazione salvata.')+'</p>';
   get('[data-more]').hidden=!more;
  }
  async function loadRows(append=false) {
   const version=++epoch,material=kind()==='material',start=append?rows.length:0;
   get('[data-reload]').hidden=true;
   if(!append){rows=[];get('[data-list]').textContent='Caricamento…'}
   get('[data-list-title]').textContent=material?'Da acquistare':'Annotazioni salvate';
   get('[data-more]').hidden=true;
   try {
    let q=material?sb.from('material_requests').select(materialFields).eq('status','requested'):
      sb.from('workspace_field_notes').select(fields);
    q=q.eq('workspace_id',workspace);
    if(destination())q=q.eq('site_id',destination());
    const {data,error}=await q.order('created_at',{ascending:false}).order('id',{ascending:false}).range(start,start+pageSize);
    if(error)throw error;
    if(!active()||version!==epoch)return;
    const seen=new Set(rows.map(r=>r.id));
    rows.push(...data.slice(0,pageSize).filter(r=>!seen.has(r.id)));
    more=data.length>pageSize;displayRows();
   } catch(error) {
    if(!active()||version!==epoch)return;
    get('[data-list]').textContent='Elenco non disponibile. '+(error.message||'Verifica la connessione.');
    get('[data-more]').hidden=true;
    get('[data-reload]').hidden=false;
   }
  }
  function resetEditor() {
   editing=null;retry=null;form().elements.body.value='';editorLabels();
  }
  function setBusy(value) {
   busy=value;get('fieldset').disabled=value;get('[data-close]').disabled=value;
   get('[data-list]').inert=value;
  }
  async function insertRows(table,records,columns) {
   const {data,error}=await sb.from(table).insert(records).select(columns);
   if(!error)return data;
   if(error.code!=='23505')throw error;
   // A previous attempt can commit before the phone receives the response.
   const old=await sb.from(table).select(columns).eq('workspace_id',workspace).in('id',records.map(r=>r.id));
   if(old.error)throw old.error;
   const byId=new Map(old.data.map(r=>[r.id,r]));
   const equal=records.every(r=>{
    const saved=byId.get(r.id);
    return saved&&saved.site_id===r.site_id&&(table==='material_requests'?saved.item===r.item:saved.kind===r.kind&&saved.body===r.body);
   });
   if(!equal)throw Error('La registrazione precedente è diversa. Controlla l’elenco prima di riprovare.');
   return old.data;
  }
  async function save(e) {
   e.preventDefault();if(busy||!active())return;
   const type=kind(),body=form().elements.body.value.trim(),siteId=destination(),material=type==='material';
   const message=get('[data-message]');
   if(!body){message.textContent='Scrivi qualcosa da salvare.';return}
   if(siteId&&!S.sites.some(s=>s.id===siteId&&!s.deleted_at)){message.textContent='Il cantiere selezionato non è disponibile.';return}
   const lines=material?body.split(/\r?\n/).map(x=>x.trim()).filter(Boolean):[body];
   const signature=JSON.stringify([type,siteId,body]);
   if(!retry||retry.signature!==signature)retry={signature,ids:lines.map(()=>crypto.randomUUID())};
   setBusy(true);message.textContent='Salvataggio…';
   try {
    if(editing) {
     const change={site_id:siteId,kind:type,body,revision:editing.revision+1};
     const result=await sb.from('workspace_field_notes').update(change).eq('workspace_id',workspace)
       .eq('id',editing.id).eq('revision',editing.revision).select(fields).maybeSingle();
     if(result.error)throw result.error;
     if(!result.data){
      const check=await sb.from('workspace_field_notes').select(fields).eq('workspace_id',workspace).eq('id',editing.id).maybeSingle();
      if(check.error)throw check.error;
      if(!check.data||!Object.entries(change).every(([k,v])=>check.data[k]===v))
       throw Error('Questa nota è stata modificata. Annulla la modifica e riaprila per leggere la versione aggiornata.');
     }
    } else if(material) {
     const records=lines.map((item,i)=>({id:retry.ids[i],workspace_id:workspace,site_id:siteId,requested_by:S.user.id,item,status:'requested',priority:'normal'}));
     const saved=await insertRows('material_requests',records,materialFields);
     onMaterialsChanged(saved.filter(r=>r.status==='requested'));
    } else {
     await insertRows('workspace_field_notes',[{id:retry.ids[0],workspace_id:workspace,site_id:siteId,kind:type,body}],fields);
    }
    resetEditor();message.textContent=material?(lines.length===1?'Materiale salvato.':lines.length+' materiali salvati.'):'Nota salvata.';
    await loadRows();
   } catch(error){message.textContent=error.message||'Salvataggio non riuscito. Riprova.'}
   finally{setBusy(false)}
  }
  async function useRow(index) {
   if(busy||!active())return;
   const row=rows[index];if(!row)return;
   if(kind()==='material') {
    setBusy(true);
    try {
     const now=new Date().toISOString();
     await updateMaterial(row.id,{status:'purchased',purchased_by:S.user.id,purchased_at:now,resolved_at:now},rows);
     onMaterialsChanged([],row.id);get('[data-message]').textContent='Materiale segnato come acquistato.';await loadRows();
    } catch(error){get('[data-message]').textContent=error.message||'Aggiornamento non riuscito.'}
    finally{setBusy(false)}
    return;
   }
   if(form().elements.body.value.trim()&&!confirm('Sostituire il testo che stai scrivendo con la nota da modificare?'))return;
   if(row.site_id&&!S.sites.some(s=>s.id===row.site_id&&!s.deleted_at)){
    get('[data-message]').textContent='Il cantiere di questa nota non è più disponibile.';return;
   }
   editing=row;retry=null;form().elements.kind.value=row.kind;
   form().elements.site_id.value=row.site_id||'';form().elements.body.value=row.body;
   get('[data-message]').textContent='';editorLabels();loadRows();form().elements.body.focus();
  }
  window.appOpenNotes=()=>{
   if(S.loading||!S.user||!S.workspace||panel.open)return;
   workspace=S.workspace;editing=null;retry=null;busy=false;
   const selected=S.tab==='sites'?S.siteDetailId:null;
   const options=S.sites.filter(s=>!s.deleted_at).map(s=>`<option value="${esc(s.id)}"${s.id===selected?' selected':''}>${esc(s.name||s.client_name)}</option>`).join('');
   panel.innerHTML=`<div class="notebook-head"><h2 id="notebook-title">Note</h2><button class="secondary" type="button" data-close>Chiudi</button></div>
    <form class="form"><fieldset><label>Cantiere<select name="site_id"><option value="">Generale / senza cantiere</option>${options}</select></label>
    <div class="notebook-kinds" role="group" aria-label="Tipo di annotazione">
     <label><input type="radio" name="kind" value="note" checked><span>Appunto</span></label>
     <label><input type="radio" name="kind" value="measurement"><span>Misure</span></label>
     <label><input type="radio" name="kind" value="material"><span>Materiali</span></label>
    </div><label><span data-body-label></span><textarea name="body" rows="3" maxlength="6000" required></textarea></label>
    <div class="mini-actions"><button type="submit" class="primary">Salva nota</button>
    <button class="secondary" type="button" data-cancel-edit hidden>Annulla modifica</button></div></fieldset></form>
    <p class="notebook-message" role="status" data-message></p><h3 data-list-title>Annotazioni salvate</h3>
    <div data-list></div><button class="secondary" type="button" data-more hidden>Mostra altre</button>
    <button class="secondary" type="button" data-reload hidden>Riprova</button>`;
   form().onsubmit=save;
   form().onchange=e=>{if(['kind','site_id'].includes(e.target.name)){editorLabels();get('[data-message]').textContent='';loadRows()}};
   get('[data-close]').onclick=()=>{if(canClose())panel.close()};
   get('[data-cancel-edit]').onclick=()=>{resetEditor();get('[data-message]').textContent='';loadRows()};
   get('[data-list]').onclick=e=>{const b=e.target.closest('button[data-row]');if(b)useRow(Number(b.dataset.row))};
   get('[data-more]').onclick=()=>loadRows(true);
   get('[data-reload]').onclick=e=>{e.currentTarget.hidden=true;loadRows()};
   editorLabels();panel.showModal();loadRows();
  };
  function canClose(){
   return !busy&&(!form().elements.body.value.trim()||confirm('Chiudere senza salvare il testo?'));
  }
  panel.addEventListener('cancel',e=>{if(!canClose())e.preventDefault()});
  panel.addEventListener('close',()=>{epoch++});
 }
};
