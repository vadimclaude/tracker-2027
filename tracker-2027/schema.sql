create table if not exists public.docs (
  id text primary key,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.docs enable row level security;

create or replace function public.merge_json(a jsonb, b jsonb)
returns jsonb language plpgsql immutable as $$
declare result jsonb := coalesce(a, '{}'::jsonb); k text; v jsonb;
begin
  if jsonb_typeof(b) <> 'object' then return b; end if;
  if jsonb_typeof(result) <> 'object' then result := '{}'::jsonb; end if;
  for k,v in select key,value from jsonb_each(b) loop
    result := jsonb_set(result, array[k], public.merge_json(result->k, v), true);
  end loop;
  return result;
end $$;

create or replace function public.patch_doc(doc_id text, doc_patch jsonb)
returns void language sql as $$
  insert into public.docs(id,data) values(doc_id,doc_patch)
  on conflict(id) do update set data = public.merge_json(docs.data,excluded.data), updated_at = now();
$$;
