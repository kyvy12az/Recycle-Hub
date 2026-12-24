create schema if not exists extensions;
create extension if not exists vector with schema extensions;

create table if not exists public.waste_guides (
    id text primary key,
    title text not null,
    material text not null,
    content text not null,
    source_title text not null,
    source_url text not null,
    source_section text not null,
    source_scope text not null,
    embedding extensions.vector(1024) not null
);

alter table public.waste_guides enable row level security;
revoke all on public.waste_guides from public, anon, authenticated;
grant select, insert, update on public.waste_guides to service_role;

notify pgrst, 'reload schema';
