alter table public.sites
  add column work_extras jsonb not null default '[]'::jsonb
  check (jsonb_typeof(work_extras) = 'array');

-- Lock the site so concurrent approvals and retries cannot apply an extra twice.
create function public.save_site_work_extra(
  p_workspace_id uuid, p_site_id uuid, p_extra_id uuid, p_action text,
  p_description text default null, p_cents bigint default null
) returns jsonb
language plpgsql security invoker set search_path = ''
as $$
declare
  job public.sites%rowtype;
  entry jsonb;
  entry_index integer;
  last_rate integer;
  description text := btrim(p_description);
  approved boolean;
  changed boolean := false;
begin
  if auth.uid() is null or coalesce(public.workspace_role(p_workspace_id)::text,'') not in ('owner','admin') then
    raise exception 'Accesso al cantiere non consentito' using errcode = '42501';
  end if;
  if p_extra_id is null or p_action is null or p_action not in ('propose','add_approved','approve') then
    raise exception 'Operazione extra non valida';
  end if;

  select * into job from public.sites
    where id=p_site_id and workspace_id=p_workspace_id and deleted_at is null for update;
  if not found then raise exception 'Cantiere non disponibile'; end if;

  select value, ordinality-1 into entry, entry_index
    from jsonb_array_elements(job.work_extras) with ordinality
    where value->>'id'=p_extra_id::text;
  if p_action='approve' then
    if entry is null then raise exception 'Lavorazione extra non trovata'; end if;
  else
    if description is null or length(description) not between 1 and 500
       or p_cents is null or p_cents not between 1 and 999999999999 then
      raise exception 'Indica la descrizione e un importo positivo, con al massimo due decimali';
    end if;
    if entry is null then
      entry_index := jsonb_array_length(job.work_extras);
      entry := jsonb_build_object('id',p_extra_id,'description',description,'cents',p_cents,
        'status','pending','created_at',now(),'created_by',auth.uid());
      changed := true;
    elsif entry->>'description' <> description or (entry->>'cents')::bigint <> p_cents then
      raise exception 'Questa lavorazione è già stata salvata con dati diversi. Riapri la scheda.';
    end if;
  end if;

  approved := p_action in ('add_approved','approve') and entry->>'status'='pending';
  if approved then
    p_cents := (entry->>'cents')::bigint;
    job.contract_value := job.contract_value + p_cents::numeric / 100;
    -- The app treats the final instalment as the balance even when its label is customized.
    if jsonb_typeof(job.payment_plan)='array' and jsonb_array_length(job.payment_plan)>0 then
      last_rate := jsonb_array_length(job.payment_plan)-1;
      if jsonb_typeof(job.payment_plan->last_rate->'cents') is distinct from 'number'
         or (job.payment_plan->last_rate->>'cents') !~ '^[0-9]+$' then
        raise exception 'Controlla l’importo dell’ultima rata nel piano pagamenti prima di approvare.';
      end if;
      job.payment_plan := jsonb_set(job.payment_plan,array[last_rate::text,'cents'],
        to_jsonb((job.payment_plan->last_rate->>'cents')::bigint + p_cents));
    end if;
    entry := entry || jsonb_build_object('status','approved','approved_at',now(),'approved_by',auth.uid());
    changed := true;
  end if;

  if changed then
    job.work_extras := jsonb_set(job.work_extras,array[entry_index::text],entry,true);
    update public.sites set work_extras=job.work_extras, contract_value=job.contract_value,
      payment_plan=job.payment_plan, updated_at=now() where id=job.id;
    if not found then raise exception 'Aggiornamento del cantiere non consentito'; end if;
  end if;
  return jsonb_build_object('work_extras',job.work_extras,
    'contract_value',job.contract_value,'payment_plan',job.payment_plan);
end;
$$;
revoke all on function public.save_site_work_extra(uuid,uuid,uuid,text,text,bigint) from public, anon;
grant execute on function public.save_site_work_extra(uuid,uuid,uuid,text,text,bigint) to authenticated;
