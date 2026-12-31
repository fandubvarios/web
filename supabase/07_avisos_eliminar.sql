-- Ocultar avisos del historial sin borrar registros de envío ni alterar el límite de Firebase.
begin;
alter table public.fv_announcements add column if not exists hidden_at timestamptz;
grant select(hidden_at) on public.fv_announcements to anon,authenticated;
grant update(hidden_at) on public.fv_announcements to authenticated;
drop policy if exists fv_announcements_read on public.fv_announcements;
create policy fv_announcements_read on public.fv_announcements for select to anon,authenticated
using ((status='sent' and hidden_at is null) or (select public.fv_is_admin()));
drop policy if exists fv_announcements_admin_hide on public.fv_announcements;
create policy fv_announcements_admin_hide on public.fv_announcements for update to authenticated
using ((select public.fv_is_admin()) and status<>'pending' and hidden_at is null)
with check ((select public.fv_is_admin()) and status<>'pending' and hidden_at is not null);
notify pgrst, 'reload schema';
commit;
