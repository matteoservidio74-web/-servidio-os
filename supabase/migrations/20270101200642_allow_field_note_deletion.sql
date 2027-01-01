-- The existing field_notes_admin policy limits this operation to the note's workspace.
grant delete on public.workspace_field_notes to authenticated;
