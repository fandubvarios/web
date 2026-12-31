-- Fandub Varios: ampliación no destructiva del casting.
-- Ejecutar en el proyecto Supabase existente ANTES de publicar el parche web.
begin;

alter table public.fv_casting add column if not exists character_gender text;
do $$ begin
 if not exists (
  select 1 from pg_constraint
  where conrelid='public.fv_casting'::regclass and conname='fv_casting_character_gender_enum'
 ) then
  alter table public.fv_casting add constraint fv_casting_character_gender_enum
  check (character_gender is null or character_gender in ('masculino','femenino'));
 end if;
end $$;
-- Las audiciones existentes permanecen sin clasificar hasta elegir su género.
grant select(character_gender) on public.fv_casting to anon,authenticated;
grant insert(character_gender), update(character_gender) on public.fv_casting to authenticated;

-- Añadir la categoría solicitada, sin invalidar los roles anteriores.
alter table public.fv_casting drop constraint if exists fv_casting_character_role_enum;
alter table public.fv_casting add constraint fv_casting_character_role_enum check (
 character_role is null or character_role in
 ('Protagonista','Coprotagonista','Secundario','Secundario recurrente','Episódico','Personaje de reparto')
);

-- Compatibilidad con los pares proyecto/rol ya almacenados.
create or replace function public.fv_valid_casting_projects(p jsonb) returns boolean
language plpgsql immutable set search_path='' as $$
declare item jsonb; t text; r text; names text[]:=array[]::text[];
begin
 if p is null then return true; end if;
 if jsonb_typeof(p)<>'array' then return false; end if;
 if jsonb_array_length(p) not between 1 and 10 then return false; end if;
 for item in select value from jsonb_array_elements(p) loop
  if jsonb_typeof(item)<>'object' or jsonb_typeof(item->'title') is distinct from 'string' then return false; end if;
  t:=btrim(item->>'title'); r:=item->>'role';
  if char_length(t) not between 2 and 150 or lower(t)=any(names) then return false; end if;
  if r is not null and (jsonb_typeof(item->'role')<>'string' or r not in
   ('Protagonista','Coprotagonista','Secundario','Secundario recurrente','Episódico','Personaje de reparto')) then return false; end if;
  names:=array_append(names,lower(t));
 end loop;
 return true;
end $$;
-- Mantener y volver a validar la restricción existente de pares.
alter table public.fv_casting drop constraint if exists fv_casting_projects_valid;
alter table public.fv_casting add constraint fv_casting_projects_valid check (public.fv_valid_casting_projects(projects));
-- No se cambian políticas de seguridad, candidaturas, estado, visibilidad ni imágenes.
notify pgrst, 'reload schema';
commit;
