begin;

create or replace function public.match_waste_guides(
    query_embedding extensions.vector(1024),
    filter_material text default null,
    match_count integer default 3
)
returns table (
    id text,
    title text,
    material text,
    content text,
    source_title text,
    source_url text,
    source_section text,
    source_scope text,
    similarity double precision
)
language sql
stable
security invoker
set search_path = ''
as $$
    select guide.id, guide.title, guide.material, guide.content,
           guide.source_title, guide.source_url, guide.source_section, guide.source_scope,
           1 - (guide.embedding operator(extensions.<=>) query_embedding) as similarity
    from public.waste_guides as guide
    where filter_material is null or guide.material = filter_material
    order by guide.embedding operator(extensions.<=>) query_embedding, guide.id
    limit greatest(1, least(coalesce(match_count, 3), 10));
$$;

revoke all on function public.match_waste_guides(extensions.vector, text, integer)
    from public, anon, authenticated;
grant execute on function public.match_waste_guides(extensions.vector, text, integer)
    to service_role;

notify pgrst, 'reload schema';
commit;
