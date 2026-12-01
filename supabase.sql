-- Crie um projeto Supabase e execute este script em SQL Editor.
create table if not exists public.products (
 id uuid primary key default gen_random_uuid(), name text not null, category text default '', unit text not null default 'un', cost numeric(12,2) not null default 0, price numeric(12,2) not null default 0, minimum integer not null default 0, created_at timestamptz not null default now()
);
create table if not exists public.stock_movements (
 id uuid primary key default gen_random_uuid(), product_id uuid not null references public.products(id) on delete cascade, kind text not null check(kind in ('in','out')), quantity integer not null check(quantity>0), note text default '', movement_date date not null default current_date, created_at timestamptz not null default now()
);
create table if not exists public.sales (
 id uuid primary key default gen_random_uuid(), total numeric(12,2) not null default 0, payment_method text not null default 'Dinheiro', sale_date date not null default current_date, created_at timestamptz not null default now()
);
create table if not exists public.sale_items (
 id uuid primary key default gen_random_uuid(), sale_id uuid not null references public.sales(id) on delete cascade, product_id uuid not null references public.products(id), quantity integer not null check(quantity>0), unit_price numeric(12,2) not null, subtotal numeric(12,2) not null, created_at timestamptz not null default now()
);
create table if not exists public.expenses (
 id uuid primary key default gen_random_uuid(), description text not null, amount numeric(12,2) not null check(amount>0), expense_date date not null default current_date, created_at timestamptz not null default now()
);
-- Enable RLS. For this starter version, all signed-in users share the same store data.
alter table public.products enable row level security;
alter table public.stock_movements enable row level security;
alter table public.sales enable row level security;
alter table public.sale_items enable row level security;
alter table public.expenses enable row level security;
-- Policies: authenticated staff can use the shared store tables.
do $$ begin
 create policy "signed users products" on public.products for all to authenticated using (true) with check (true);
exception when duplicate_object then null; end $$;
do $$ begin
 create policy "signed users movements" on public.stock_movements for all to authenticated using (true) with check (true);
exception when duplicate_object then null; end $$;
do $$ begin
 create policy "signed users sales" on public.sales for all to authenticated using (true) with check (true);
exception when duplicate_object then null; end $$;
do $$ begin
 create policy "signed users sale items" on public.sale_items for all to authenticated using (true) with check (true);
exception when duplicate_object then null; end $$;
do $$ begin
 create policy "signed users expenses" on public.expenses for all to authenticated using (true) with check (true);
exception when duplicate_object then null; end $$;
-- Realtime publication for live refresh (ignore if already included).
do $$ begin alter publication supabase_realtime add table public.products, public.stock_movements, public.sales, public.sale_items, public.expenses;
exception when duplicate_object then null; end $$;
