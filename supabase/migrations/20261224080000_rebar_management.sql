-- Rebar Management: projects, team access, bars, shop drawings and their files.
-- All names start with rebar, so the site can share a Supabase project with other apps.
-- Every row belongs to a project, and only members of that project can reach it.

create schema if not exists rebar_private;
revoke all on schema rebar_private from public;
grant usage on schema rebar_private to authenticated;

create table public.rebar_projects (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 120),
  subtitle text not null default '' check (length(subtitle) <= 160),
  settings jsonb not null default '{}',   -- shapes, prices, shortest reusable offcut, upload log
  version bigint not null default 0,      -- goes up by one with every save
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.rebar_members (
  project_id uuid not null references public.rebar_projects on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  email text not null,
  role text not null default 'editor' check (role in ('owner', 'editor')),
  created_at timestamptz not null default now(),
  primary key (project_id, user_id)
);
create index rebar_members_user on public.rebar_members (user_id);

create table public.rebar_invites (
  project_id uuid not null references public.rebar_projects on delete cascade,
  email text not null check (email = lower(email) and email like '%_@_%'),
  token uuid not null unique default gen_random_uuid(),   -- the secret part of the invite link
  created_at timestamptz not null default now(),
  primary key (project_id, email)
);

-- The website keeps each record in `data`. The other columns are read from it, for filtering and reports.
create table public.rebar_surplus (
  project_id uuid not null references public.rebar_projects on delete cascade,
  id text not null, pos double precision not null, data jsonb not null,
  code text generated always as (data->>'code') stored,
  source text generated always as (data->>'from') stored,
  diameter numeric generated always as ((data->>'dia')::numeric) stored,
  shape text generated always as (data->>'shape') stored,
  length_mm numeric generated always as ((data->>'len')::numeric) stored,
  quantity numeric generated always as ((data->>'qty')::numeric) stored,
  primary key (project_id, id)
);

create table public.rebar_needs (
  project_id uuid not null references public.rebar_projects on delete cascade,
  id text not null, pos double precision not null, data jsonb not null,
  code text generated always as (data->>'code') stored,
  shop_drawing text generated always as (data->>'el') stored,
  diameter numeric generated always as ((data->>'dia')::numeric) stored,
  shape text generated always as (data->>'shape') stored,
  length_mm numeric generated always as ((data->>'len')::numeric) stored,
  quantity numeric generated always as ((data->>'qty')::numeric) stored,
  primary key (project_id, id)
);

create table public.rebar_cutting_plan (
  project_id uuid not null references public.rebar_projects on delete cascade,
  id text not null, pos double precision not null, data jsonb not null,
  surplus_id text generated always as (data->>'src') stored,
  bars numeric generated always as ((data->>'bars')::numeric) stored,
  bars_done numeric generated always as ((data->>'done')::numeric) stored,
  primary key (project_id, id)
);

create table public.rebar_drawings (
  project_id uuid not null references public.rebar_projects on delete cascade,
  id text not null, pos double precision not null, data jsonb not null,
  title text generated always as (data->>'title') stored,
  number text generated always as (data->>'no') stored,
  file_name text generated always as (data->>'file') stored,
  primary key (project_id, id)
);

-- ---------- who may do what ----------
create function rebar_private.is_member(p uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.rebar_members where project_id = p and user_id = (select auth.uid())) $$;
create function rebar_private.is_owner(p uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.rebar_members where project_id = p and user_id = (select auth.uid()) and role = 'owner') $$;
revoke all on function rebar_private.is_member(uuid), rebar_private.is_owner(uuid) from public;
grant execute on function rebar_private.is_member(uuid), rebar_private.is_owner(uuid) to authenticated;

alter table public.rebar_projects enable row level security;
alter table public.rebar_members enable row level security;
alter table public.rebar_invites enable row level security;
create policy "members read their project" on public.rebar_projects for select to authenticated using (rebar_private.is_member(id));
create policy "members save their project" on public.rebar_projects for update to authenticated using (rebar_private.is_member(id)) with check (rebar_private.is_member(id));
create policy "members see their team" on public.rebar_members for select to authenticated using (rebar_private.is_member(project_id));
create policy "owner removes others" on public.rebar_members for delete to authenticated using (rebar_private.is_owner(project_id) and role <> 'owner');
create policy "owner sees invites" on public.rebar_invites for select to authenticated using (rebar_private.is_owner(project_id));
create policy "owner invites" on public.rebar_invites for insert to authenticated with check (rebar_private.is_owner(project_id));
create policy "owner cancels invites" on public.rebar_invites for delete to authenticated using (rebar_private.is_owner(project_id));

revoke all on public.rebar_projects, public.rebar_members, public.rebar_invites, public.rebar_surplus, public.rebar_needs, public.rebar_cutting_plan, public.rebar_drawings from anon, authenticated;
grant select, update on public.rebar_projects to authenticated;
grant select, delete on public.rebar_members to authenticated;
grant select, insert (project_id, email), delete on public.rebar_invites to authenticated;

do $$ declare t text; begin
  foreach t in array array['rebar_surplus', 'rebar_needs', 'rebar_cutting_plan', 'rebar_drawings'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "members only" on public.%I for all to authenticated using (rebar_private.is_member(project_id)) with check (rebar_private.is_member(project_id))', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- ---------- functions the website calls ----------
create function public.rebar_create_project(p_name text, p_subtitle text default '') returns uuid
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); n uuid;
begin
  if u is null then raise exception 'Sign in first'; end if;
  insert into public.rebar_projects (name, subtitle) values (trim(p_name), trim(p_subtitle)) returning id into n;
  insert into public.rebar_members (project_id, user_id, email, role) select n, u, lower(email), 'owner' from auth.users where id = u;
  return n;
end $$;

-- Joins the project of an invite link. The link alone is not enough: it works once, and only for the invited email address.
create function public.rebar_accept_invite(p_token uuid) returns uuid language plpgsql security definer set search_path = '' as $$
declare e text; p uuid;
begin
  select lower(email) into e from auth.users where id = auth.uid();
  delete from public.rebar_invites where token = p_token and email = e returning project_id into p;
  if p is not null then insert into public.rebar_members (project_id, user_id, email) values (p, auth.uid(), e) on conflict do nothing; end if;
  return p;
end $$;

create function public.rebar_load_project(p_id uuid) returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('version', p.version, 'settings', p.settings,
    'stock', coalesce((select jsonb_agg(jsonb_build_array(pos, data) order by pos) from public.rebar_surplus where project_id = p.id), '[]'),
    'needs', coalesce((select jsonb_agg(jsonb_build_array(pos, data) order by pos) from public.rebar_needs where project_id = p.id), '[]'),
    'plan', coalesce((select jsonb_agg(jsonb_build_array(pos, data) order by pos) from public.rebar_cutting_plan where project_id = p.id), '[]'),
    'drawings', coalesce((select jsonb_agg(jsonb_build_array(pos, data) order by pos) from public.rebar_drawings where project_id = p.id), '[]'))
  from public.rebar_projects p where p.id = p_id
$$;

-- Saves only what changed, all or nothing. Refused when somebody else saved after p_version.
-- p_changes: {"stock": {"put": [[pos, record], ...], "del": [id, ...]}, "needs": ..., "plan": ..., "drawings": ...}
create function public.rebar_save_project(p_id uuid, p_version bigint, p_settings jsonb, p_changes jsonb) returns bigint
language plpgsql security invoker set search_path = '' as $$
declare v bigint; k text; t text;
begin
  update public.rebar_projects set version = version + 1, settings = coalesce(p_settings, settings), updated_at = now()
    where id = p_id and version = p_version returning version into v;
  if v is null then raise exception 'conflict' using errcode = 'PT409'; end if;
  for k, t in select * from (values ('stock', 'rebar_surplus'), ('needs', 'rebar_needs'), ('plan', 'rebar_cutting_plan'), ('drawings', 'rebar_drawings')) m loop
    if jsonb_typeof(p_changes->k->'del') = 'array' then
      execute format('delete from public.%I where project_id = $1 and id in (select jsonb_array_elements_text($2))', t) using p_id, p_changes->k->'del';
    end if;
    if jsonb_typeof(p_changes->k->'put') = 'array' then
      execute format('insert into public.%I (project_id, id, pos, data) select $1, e->1->>''id'', (e->>0)::float8, e->1 from jsonb_array_elements($2) e
        on conflict (project_id, id) do update set pos = excluded.pos, data = excluded.data', t) using p_id, p_changes->k->'put';
    end if;
  end loop;
  return v;
end $$;

revoke all on function public.rebar_create_project(text, text), public.rebar_accept_invite(uuid), public.rebar_load_project(uuid), public.rebar_save_project(uuid, bigint, jsonb, jsonb) from public, anon;
grant execute on function public.rebar_create_project(text, text), public.rebar_accept_invite(uuid), public.rebar_load_project(uuid), public.rebar_save_project(uuid, bigint, jsonb, jsonb) to authenticated;

-- ---------- shop drawing files: private, stored as <project id>/<drawing id> ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('rebar-drawings', 'rebar-drawings', false, 52428800, array['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do nothing;

create function rebar_private.file_project(p_name text) returns uuid language sql immutable set search_path = '' as
$$ select case when split_part(p_name, '/', 1) ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then split_part(p_name, '/', 1)::uuid end $$;
revoke all on function rebar_private.file_project(text) from public;
grant execute on function rebar_private.file_project(text) to authenticated;
create policy "rebar drawing files: members read" on storage.objects for select to authenticated using (bucket_id = 'rebar-drawings' and rebar_private.is_member(rebar_private.file_project(name)));
create policy "rebar drawing files: members add" on storage.objects for insert to authenticated with check (bucket_id = 'rebar-drawings' and rebar_private.is_member(rebar_private.file_project(name)));
create policy "rebar drawing files: members replace" on storage.objects for update to authenticated using (bucket_id = 'rebar-drawings' and rebar_private.is_member(rebar_private.file_project(name))) with check (bucket_id = 'rebar-drawings' and rebar_private.is_member(rebar_private.file_project(name)));
create policy "rebar drawing files: members delete" on storage.objects for delete to authenticated using (bucket_id = 'rebar-drawings' and rebar_private.is_member(rebar_private.file_project(name)));
