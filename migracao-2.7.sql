begin;
create or replace function public.delete_unused_product(pid uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  if public.store_role() is distinct from 'admin' then
    raise exception 'Somente administradores podem excluir produtos.';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(91327);
  perform 1 from public.products where id=pid for update;
  if not found then raise exception 'Produto não encontrado.'; end if;
  if exists(select 1 from public.stock_movements where product_id=pid)
     or exists(select 1 from public.sale_items where product_id=pid) then
    raise exception 'Produto possui histórico de vendas ou movimentações. Exclusão bloqueada.';
  end if;
  delete from public.products where id=pid;
end;
$$;
revoke all on function public.delete_unused_product(uuid) from public, anon, authenticated;
grant execute on function public.delete_unused_product(uuid) to authenticated;
-- Impede exclusão direta pela API, inclusive por administradores.
revoke delete on public.products from public, anon, authenticated;
commit;
