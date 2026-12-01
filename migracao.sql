begin;
-- Execute como proprietário no SQL Editor. Substitua o email antes de executar.
create table if not exists public.staff(user_id uuid primary key references auth.users(id), role text not null check(role in ('admin','staff')));
insert into public.staff select id,'admin' from auth.users where lower(email)=lower('maxwell13lima@gmail.com') on conflict(user_id) do update set role='admin';
do $$ begin if not exists(select 1 from public.staff where role='admin') then raise exception 'Informe o email do administrador existente'; end if; end $$;
create or replace function public.store_role() returns text language sql stable security definer set search_path='' as $$ select role from public.staff where user_id=auth.uid() $$;
revoke all on function public.store_role() from public; grant execute on function public.store_role() to authenticated;
alter table public.products add column if not exists barcode text, add column if not exists expiry date, add column if not exists supplier text;
create table if not exists public.customers(id uuid primary key default gen_random_uuid(), name text not null, created_at timestamptz default now());
create table if not exists public.debt_payments(id uuid primary key default gen_random_uuid(), customer_id uuid references public.customers(id), amount numeric(12,2) not null check(amount>0), created_at timestamptz default now());
alter table public.sales add column if not exists customer_id uuid references public.customers(id), add column if not exists discount numeric(12,2) default 0;
alter table public.sale_items add column if not exists unit_cost numeric(12,2);
create table if not exists public.cash_sessions(id uuid primary key default gen_random_uuid(), opened_by uuid default auth.uid(), opening numeric(12,2) not null check(opening>=0), closing numeric(12,2), closed_at timestamptz, created_at timestamptz default now());
create unique index if not exists one_open_cash on public.cash_sessions ((true)) where closed_at is null;
do $$ declare t text; p record; begin foreach t in array array['products','stock_movements','sales','sale_items','expenses','customers','debt_payments','cash_sessions','staff'] loop
 execute format('alter table public.%I enable row level security',t);
 for p in select policyname from pg_policies where schemaname='public' and tablename=t loop execute format('drop policy %I on public.%I',p.policyname,t); end loop;
 execute format('revoke all on public.%I from anon, authenticated',t);
 execute format('grant select on public.%I to authenticated',t);
 execute format('create policy read_store on public.%I for select to authenticated using (public.store_role() is not null)',t);
 if t in ('products','expenses','cash_sessions','customers','debt_payments') then
 execute format('grant insert, update on public.%I to authenticated',t);
 execute format('create policy write_store on public.%I for all to authenticated using (public.store_role() = ''admin'') with check (public.store_role() = ''admin'')',t);
 end if;
 if t <> 'staff' and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename=t) then execute format('alter publication supabase_realtime add table public.%I',t); end if;
 end loop; end $$;
create or replace function public.move_stock(pid uuid, typ text, qty integer, memo text) returns void language plpgsql security definer set search_path='' as $$ declare available bigint; begin
 if public.store_role() is distinct from 'admin' then raise exception 'Sem permissão'; end if;
 perform pg_advisory_xact_lock(91327); perform 1 from public.products where id=pid; if not found or qty is null or qty<=0 or typ not in ('in','out') then raise exception 'Movimento inválido'; end if;
 select coalesce(sum(case when kind='in' then quantity else -quantity end),0) into available from public.stock_movements where product_id=pid;
 if typ='out' and qty>available then raise exception 'Estoque insuficiente'; end if;
 insert into public.stock_movements(product_id,kind,quantity,note,movement_date) values(pid,typ,qty,memo,(now() at time zone 'America/Fortaleza')::date); end $$;
create or replace function public.checkout_v2(lines jsonb, method text, rebate numeric, customer uuid, request_id uuid) returns uuid language plpgsql security definer set search_path='' as $$ declare r record; p public.products%rowtype; available bigint; total numeric:=0; sid uuid; begin
 if public.store_role() is null then raise exception 'Sem permissão'; end if;
 perform pg_advisory_xact_lock(91327);
 select id into sid from public.sales where id=request_id; if found then return sid; end if;
 if request_id is null or jsonb_typeof(lines) is distinct from 'array' or jsonb_array_length(lines)=0 or rebate is null or rebate<0 or method not in ('Dinheiro','Pix','Cartão de débito','Cartão de crédito','Outro','Fiado') or (method='Fiado' and customer is null) then raise exception 'Venda inválida'; end if;
 if exists(select 1 from jsonb_to_recordset(lines) as x(id uuid,qty integer) where id is null or qty is null or qty<=0) then raise exception 'Item inválido'; end if;
 for r in select id,sum(qty)::integer qty from jsonb_to_recordset(lines) as x(id uuid,qty integer) group by id loop
 select * into p from public.products where id=r.id; if not found then raise exception 'Produto inexistente'; end if;
 select coalesce(sum(case when kind='in' then quantity else -quantity end),0) into available from public.stock_movements where product_id=r.id;
 if available<r.qty or p.price<0 then raise exception 'Estoque insuficiente ou preço inválido: %',p.name; end if; total:=total+p.price*r.qty; end loop;
 if rebate>total then raise exception 'Desconto inválido'; end if;
 insert into public.sales(id,total,payment_method,sale_date,customer_id,discount) values(request_id,total-rebate,method,(now() at time zone 'America/Fortaleza')::date,customer,rebate) returning id into sid;
 for r in select id,sum(qty)::integer qty from jsonb_to_recordset(lines) as x(id uuid,qty integer) group by id loop
 select * into p from public.products where id=r.id;
 insert into public.sale_items(sale_id,product_id,quantity,unit_price,subtotal,unit_cost) values(sid,p.id,r.qty,p.price,p.price*r.qty,p.cost);
 insert into public.stock_movements(product_id,kind,quantity,note,movement_date) values(p.id,'out',r.qty,'Venda #'||sid::text,(now() at time zone 'America/Fortaleza')::date); end loop; return sid; end $$;
revoke all on function public.move_stock(uuid,text,integer,text), public.checkout_v2(jsonb,text,numeric,uuid,uuid) from public,anon;
grant execute on function public.move_stock(uuid,text,integer,text), public.checkout_v2(jsonb,text,numeric,uuid,uuid) to authenticated;
commit;
