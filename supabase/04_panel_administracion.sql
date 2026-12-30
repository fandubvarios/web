-- Fandub Varios: migración segura y repetible del panel.
-- Ejecutar sobre el proyecto Supabase existente, no reinstalar la base.
begin;
-- Estado y visibilidad independientes; conservar la publicación actual.
do $$ begin
 if not exists (select 1 from information_schema.columns where table_schema='public' and table_name='fv_casting' and column_name='is_public') then
  alter table public.fv_casting add column is_public boolean not null default false;
  update public.fv_casting set is_public = status in ('open','closed');
 end if;
end $$;
-- Los antiguos borradores quedan ocultos y finalizados; se pueden reabrir.
update public.fv_casting set status='closed', is_public=false where status='draft';
alter table public.fv_casting alter column status set default 'closed';
grant select(is_public) on public.fv_casting to anon, authenticated;
grant insert(is_public), update(is_public), delete on public.fv_casting to authenticated;
drop policy if exists fv_casting_read on public.fv_casting;
create policy fv_casting_read on public.fv_casting for select to anon,authenticated
using ((is_public and status in ('open','closed')) or (select public.fv_is_admin()));
-- La FK de candidaturas sigue RESTRICT: no borrar datos privados por accidente.
drop policy if exists fv_casting_admin_delete on public.fv_casting;
create policy fv_casting_admin_delete on public.fv_casting for delete to authenticated
using ((select public.fv_is_admin()));
-- Ocultar una audición impide también solicitar la imagen privada.
create or replace function public.fv_casting_image_public(p_name text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(
  select 1 from public.fv_casting c cross join lateral jsonb_each_text(c.character_images) j
  where c.is_public and c.status in ('open','closed') and j.key=any(c.characters) and j.value=p_name
 )
$$;
revoke all on function public.fv_casting_image_public(text) from public;
grant execute on function public.fv_casting_image_public(text) to anon,authenticated;
-- La RPC rechaza candidaturas por ID cuando la audición está oculta o finalizada.
create or replace function public.fv_apply_casting(p_casting uuid,p_alias text,p_contact text,p_character text,p_sample text,p_consent boolean) returns uuid
 language plpgsql security definer set search_path='' as $$
 declare uid uuid:=auth.uid(); result uuid; castingrow record;
 begin
 if uid is null then raise exception 'Debes iniciar una sesión de visitante';end if;
 p_alias:=btrim(coalesce(p_alias,''));p_contact:=btrim(coalesce(p_contact,''));p_character:=btrim(coalesce(p_character,''));p_sample:=btrim(coalesce(p_sample,''));
 if p_consent is distinct from true or char_length(p_alias) not between 2 and 80 or char_length(p_contact) not between 3 and 200 or char_length(p_character) not between 1 and 150 or char_length(p_sample) not between 10 and 1000 or p_sample !~* '^https://[^[:space:]]+$' then raise exception 'Revisa los datos y el consentimiento';end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text,2));
 if (select count(*) from public.fv_applications where applicant_id=uid and created_at>now()-interval '24 hours')>=5 then raise exception 'Límite diario de candidaturas'; end if;
 select status,characters,is_public into castingrow from public.fv_casting where id=p_casting for share;
 if not found or castingrow.status<>'open' or not castingrow.is_public or not (p_character=any(castingrow.characters)) then raise exception 'Audición cerrada o personaje no disponible';end if;
 insert into public.fv_applications(casting_id,applicant_id,alias,contact,character,sample_url,consent) values(p_casting,uid,p_alias,p_contact,p_character,p_sample,true) returning id into result;
 return result;
 end $$;
revoke all on function public.fv_apply_casting(uuid,text,text,text,text,boolean) from public,anon;
grant execute on function public.fv_apply_casting(uuid,text,text,text,text,boolean) to authenticated;

-- Migración no destructiva, compatible con convocatorias existentes sin rol.

alter table public.fv_casting add column if not exists character_role text;
do $$ begin
 if not exists(select 1 from pg_constraint where conrelid='public.fv_casting'::regclass and conname='fv_casting_character_role_enum') then
  alter table public.fv_casting add constraint fv_casting_character_role_enum check(
   character_role is null or character_role in ('Protagonista','Coprotagonista','Secundario recurrente','Episódico')
  );
 end if;
end $$;
grant select(character_role) on public.fv_casting to anon, authenticated;
grant insert(character_role), update(character_role) on public.fv_casting to authenticated;
-- RLS existente limita escritura al administrador real. No se cambian datos previos.


commit;

-- Extensión: una audición, múltiples pares proyecto/rol.
begin;
alter table public.fv_casting drop constraint if exists fv_casting_character_role_enum;
alter table public.fv_casting add constraint fv_casting_character_role_enum check (
 character_role is null or character_role in ('Protagonista','Coprotagonista','Secundario','Secundario recurrente','Episódico')
);
alter table public.fv_casting add column if not exists projects jsonb;
-- Backfill: cada audición existente conserva su título y su rol (o falta de rol).
update public.fv_casting set projects=jsonb_build_array(jsonb_build_object('title',title,'role',character_role)) where projects is null;
create or replace function public.fv_valid_casting_projects(p jsonb) returns boolean
language plpgsql immutable set search_path='' as $$
declare item jsonb; t text; r text; names text[]:=array[]::text[];
begin
 if p is null then return true; end if; -- clientes antiguos siguen siendo compatibles
 if jsonb_typeof(p)<>'array' then return false; end if;
 if jsonb_array_length(p) not between 1 and 10 then return false; end if;
 for item in select value from jsonb_array_elements(p) loop
  if jsonb_typeof(item)<>'object' or jsonb_typeof(item->'title') is distinct from 'string' then return false; end if;
  t:=btrim(item->>'title'); r:=item->>'role';
  if char_length(t) not between 2 and 150 or lower(t)=any(names) then return false; end if;
  if r is not null and (jsonb_typeof(item->'role')<>'string' or r not in ('Protagonista','Coprotagonista','Secundario','Secundario recurrente','Episódico')) then return false; end if;
  names:=array_append(names,lower(t));
 end loop;
 return true;
end $$;
alter table public.fv_casting drop constraint if exists fv_casting_projects_valid;
alter table public.fv_casting add constraint fv_casting_projects_valid check (public.fv_valid_casting_projects(projects));
grant select(projects) on public.fv_casting to anon, authenticated;
grant insert(projects), update(projects) on public.fv_casting to authenticated;
commit;
