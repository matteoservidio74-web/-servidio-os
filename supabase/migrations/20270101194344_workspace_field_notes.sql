create table public.workspace_field_notes (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  site_id uuid references public.sites(id) on delete cascade,
  kind text not null check (kind in ('note','measurement')),
  body text not null check (length(btrim(body)) between 1 and 6000),
  revision integer not null default 1 check (revision > 0),
  created_at timestamptz not null default now()
);
create index workspace_field_notes_recent on public.workspace_field_notes (workspace_id, created_at desc, id desc);
create index workspace_field_notes_site_recent on public.workspace_field_notes (site_id, created_at desc, id desc);
alter table public.workspace_field_notes enable row level security;

create policy field_notes_admin on public.workspace_field_notes
  for all to authenticated
  using (public.workspace_role(workspace_id) in ('owner','admin'))
  with check (
    public.workspace_role(workspace_id) in ('owner','admin')
    and (site_id is null or exists (
      select 1 from public.sites s
      where s.id = workspace_field_notes.site_id
        and s.workspace_id = workspace_field_notes.workspace_id and s.deleted_at is null
    ))
  );
revoke all on public.workspace_field_notes from public, anon, authenticated;
grant select on public.workspace_field_notes to authenticated;
grant insert (id,workspace_id,site_id,kind,body), update (site_id,kind,body,revision)
  on public.workspace_field_notes to authenticated;
