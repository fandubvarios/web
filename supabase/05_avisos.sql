-- Migración no destructiva para avisos públicos. No modifica audiciones/comentarios.
begin;
create table if not exists public.fv_announcements (
 id uuid primary key,
 title text not null check(char_length(title) between 2 and 80),
 body text not null check(char_length(body) between 1 and 400),
 status text not null default 'pending' check(status in ('pending','sent','failed','uncertain')),
 created_at timestamptz not null default now(),
 sent_at timestamptz,
 created_by uuid not null references auth.users(id) on delete restrict
);
alter table public.fv_announcements enable row level security;
revoke all on public.fv_announcements from public,anon,authenticated;
grant select(id,title,body,status,created_at,sent_at) on public.fv_announcements to anon,authenticated;
grant select,insert,update on public.fv_announcements to service_role;
drop policy if exists fv_announcements_read on public.fv_announcements;
create policy fv_announcements_read on public.fv_announcements for select to anon,authenticated
using(status='sent' or (select public.fv_is_admin()));
create index if not exists fv_announcements_created_idx on public.fv_announcements(created_at desc);
commit;
