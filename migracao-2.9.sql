begin;
alter table public.products add column if not exists archived boolean not null default false;
create or replace function public.set_product_archived(pid uuid, archived_value boolean)
returns void language plpgsql security definer set search_path='' as $$
begin
 if public.store_role() is distinct from 'admin' then raise exception 'Somente administradores.'; end if;
 if archived_value is null then raise exception 'Estado inválido.'; end if;
 perform pg_catalog.pg_advisory_xact_lock(91327);
 update public.products set archived=archived_value where id=pid;
 if not found then raise exception 'Produto não encontrado.'; end if;
end; $$;
revoke all on function public.set_product_archived(uuid,boolean) from public, anon, authenticated;
grant execute on function public.set_product_archived(uuid,boolean) to authenticated;
-- Prevent new stock movements for archived products, including stale clients.
create or replace function public.guard_archived_product() returns trigger language plpgsql security definer set search_path='' as $$
declare is_archived boolean;
begin
 select archived into is_archived from public.products where id=new.product_id for share;
 if is_archived then raise exception 'Produto arquivado. Restaure antes de movimentar.'; end if;
 return new;
end; $$;
revoke all on function public.guard_archived_product() from public, anon, authenticated;
drop trigger if exists guard_archived_stock on public.stock_movements;
create trigger guard_archived_stock before insert on public.stock_movements for each row execute function public.guard_archived_product();
drop trigger if exists guard_archived_sale on public.sale_items;
create trigger guard_archived_sale before insert on public.sale_items for each row execute function public.guard_archived_product();

-- Correções administrativas de movimentações manuais; vendas permanecem intactas.
create or replace function public.correct_stock_movement(mid uuid, expected_kind text, expected_qty integer, expected_note text, new_kind text, new_qty integer, new_note text, remove_row boolean)
returns void language plpgsql security definer set search_path='' as $$
declare m public.stock_movements%rowtype; balance bigint;
begin
 if public.store_role() is distinct from 'admin' then raise exception 'Somente administradores.'; end if;
 perform pg_catalog.pg_advisory_xact_lock(91327);
 select * into m from public.stock_movements where id=mid for update;
 if not found then raise exception 'Movimentação não encontrada.'; end if;
 if m.kind is distinct from expected_kind or m.quantity is distinct from expected_qty or m.note is distinct from expected_note then raise exception 'Registro alterado. Atualize a página.'; end if;
 if coalesce(m.note,'') ~* '^Venda[[:space:]]*#' then raise exception 'Movimentações de vendas não podem ser alteradas aqui.'; end if;
 if remove_row is null then raise exception 'Operação inválida.'; end if;
 select coalesce(sum(case when kind='in' then quantity::bigint else -quantity::bigint end),0) into balance from public.stock_movements where product_id=m.product_id and id<>mid;
 if not remove_row then
  if new_kind is null or new_kind not in ('in','out') or new_qty is null or new_qty<=0 or coalesce(new_note,'') ~* '^[[:space:]]*Venda[[:space:]]*#' then raise exception 'Movimentação inválida.'; end if;
  balance:=balance+case when new_kind='in' then new_qty::bigint else -new_qty::bigint end;
 end if;
 if balance<0 then raise exception 'Correção deixaria o estoque negativo.'; end if;
 if remove_row then delete from public.stock_movements where id=mid;
 else update public.stock_movements set kind=new_kind,quantity=new_qty,note=new_note where id=mid; end if;
end; $$;
revoke all on function public.correct_stock_movement(uuid,text,integer,text,text,integer,text,boolean) from public,anon,authenticated;
grant execute on function public.correct_stock_movement(uuid,text,integer,text,text,integer,text,boolean) to authenticated;
revoke update,delete on public.stock_movements from public,anon,authenticated;

commit;
notify pgrst, 'reload schema';
