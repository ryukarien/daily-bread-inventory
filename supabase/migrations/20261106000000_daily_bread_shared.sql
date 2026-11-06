create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique,
  role text not null check (role in ('staff', 'admin'))
);

create table if not exists public.products (
  id text primary key,
  name text not null,
  category text not null,
  price numeric(12, 2) not null check (price >= 0),
  stock integer check (stock is null or stock >= 0)
);

create table if not exists public.day_sessions (
  date date primary key,
  opening_cash numeric(12, 2) not null default 0 check (opening_cash >= 0),
  opened_by text not null,
  opened_at timestamptz not null default now(),
  status text not null check (status in ('open', 'closed')),
  closing_cash numeric(12, 2) check (closing_cash is null or closing_cash >= 0),
  closed_by text,
  closed_at timestamptz
);

create table if not exists public.daily_stock (
  date date not null,
  product_id text not null,
  name text not null,
  stock_start integer not null check (stock_start >= 0),
  stock_left integer not null check (stock_left >= 0),
  primary key (date, product_id)
);

create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  date date not null,
  time timestamptz not null,
  staff text not null,
  type text not null check (type in ('Regular', 'Promotional', 'Receivable')),
  discount_type text not null default 'None',
  subtotal numeric(12, 2) not null check (subtotal >= 0),
  discount numeric(12, 2) not null default 0 check (discount >= 0),
  total numeric(12, 2) not null check (total >= 0),
  pay_method text not null default '',
  cash numeric(12, 2) not null default 0 check (cash >= 0),
  gcash numeric(12, 2) not null default 0 check (gcash >= 0),
  taken_by text not null default '',
  voided boolean not null default false,
  voided_by text,
  updated_by text,
  updated_at timestamptz
);

create index if not exists transactions_date_time_idx on public.transactions(date, time desc);

create table if not exists public.transaction_items (
  id text primary key,
  transaction_id uuid not null references public.transactions(id) on delete cascade,
  product_id text not null,
  name text not null,
  price numeric(12, 2) not null check (price >= 0),
  price_at_sale numeric(12, 2) not null check (price_at_sale >= 0),
  qty integer not null check (qty > 0)
);

create index if not exists transaction_items_transaction_id_idx on public.transaction_items(transaction_id);

create table if not exists public.menu_activity (
  id text primary key,
  action text not null check (action in ('added', 'updated', 'deleted')),
  message text not null,
  changed_by text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.menu_activity_reads (
  activity_id text not null references public.menu_activity(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  primary key (activity_id, user_id)
);

create or replace function public.current_daily_bread_role()
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select role from public.profiles where id = (select auth.uid())
$$;

alter table public.profiles enable row level security;
alter table public.products enable row level security;
alter table public.day_sessions enable row level security;
alter table public.daily_stock enable row level security;
alter table public.transactions enable row level security;
alter table public.transaction_items enable row level security;
alter table public.menu_activity enable row level security;
alter table public.menu_activity_reads enable row level security;

drop policy if exists "Users can read their own profile" on public.profiles;
create policy "Users can read their own profile" on public.profiles
  for select to authenticated using (id = (select auth.uid()));

drop policy if exists "Authenticated users can read products" on public.products;
create policy "Authenticated users can read products" on public.products
  for select to authenticated using (true);

drop policy if exists "Authenticated users can read day sessions" on public.day_sessions;
create policy "Authenticated users can read day sessions" on public.day_sessions
  for select to authenticated using (true);

drop policy if exists "Authenticated users can read daily stock" on public.daily_stock;
create policy "Authenticated users can read daily stock" on public.daily_stock
  for select to authenticated using (true);

drop policy if exists "Authenticated users can read transactions" on public.transactions;
create policy "Authenticated users can read transactions" on public.transactions
  for select to authenticated using (true);

drop policy if exists "Authenticated users can read transaction items" on public.transaction_items;
create policy "Authenticated users can read transaction items" on public.transaction_items
  for select to authenticated using (true);

drop policy if exists "Authenticated users can read menu activity" on public.menu_activity;
create policy "Authenticated users can read menu activity" on public.menu_activity
  for select to authenticated using (true);

drop policy if exists "Authenticated users can read activity receipts" on public.menu_activity_reads;
create policy "Authenticated users can read activity receipts" on public.menu_activity_reads
  for select to authenticated using (user_id = (select auth.uid()));

revoke all on public.profiles, public.products, public.day_sessions, public.daily_stock,
  public.transactions, public.transaction_items, public.menu_activity, public.menu_activity_reads
  from anon, authenticated;
grant select on public.profiles, public.products, public.day_sessions, public.daily_stock,
  public.transactions, public.transaction_items, public.menu_activity, public.menu_activity_reads
  to authenticated;

create or replace function public.save_menu_item(p_product jsonb)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  existing public.products%rowtype;
  item_id text := p_product->>'id';
  item_name text := trim(p_product->>'name');
  item_category text := trim(p_product->>'category');
  item_price numeric(12, 2) := (p_product->>'price')::numeric;
  has_changed boolean;
  changed_fields text[];
begin
  if public.current_daily_bread_role() is distinct from 'admin' then raise exception 'Only admin can manage menu items.'; end if;
  if item_id is null or item_name = '' or item_category = '' or item_price < 0 then raise exception 'Invalid menu item.'; end if;
  select * into existing from public.products where id = item_id for update;
  if found then
    changed_fields := array_remove(array[
      case when existing.name is distinct from item_name then 'name' end,
      case when existing.category is distinct from item_category then 'category' end,
      case when existing.price is distinct from item_price then 'price' end
    ], null);
    has_changed := cardinality(changed_fields) > 0;
    update public.products set name = item_name, category = item_category, price = item_price where id = item_id;
    if has_changed then
      insert into public.menu_activity(id, action, message, changed_by)
      select gen_random_uuid()::text, 'updated',
        format('Menu item "%s" was updated (%s).', existing.name, array_to_string(changed_fields, ', ')), username
      from public.profiles where id = auth.uid();
    end if;
    return has_changed;
  end if;
  insert into public.products(id, name, category, price, stock) values (item_id, item_name, item_category, item_price, null);
  insert into public.menu_activity(id, action, message, changed_by)
    select gen_random_uuid()::text, 'added', format('Menu item "%s" was added.', item_name), username
    from public.profiles where id = auth.uid();
  return true;
end
$$;

create or replace function public.remove_menu_item(p_product_id text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  removed_name text;
begin
  if public.current_daily_bread_role() is distinct from 'admin' then raise exception 'Only admin can manage menu items.'; end if;
  select name into removed_name from public.products where id = p_product_id for update;
  if removed_name is null then raise exception 'Menu item not found.'; end if;
  delete from public.products where id = p_product_id;
  insert into public.menu_activity(id, action, message, changed_by)
    select gen_random_uuid()::text, 'deleted', format('Menu item "%s" was deleted.', removed_name), username
    from public.profiles where id = auth.uid();
end
$$;

create or replace function public.mark_menu_activity_read(p_activity_id text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then raise exception 'Sign in is required.'; end if;
  insert into public.menu_activity_reads(activity_id, user_id)
  values (p_activity_id, auth.uid()) on conflict do nothing;
end
$$;

create or replace function public.set_product_stock(p_product_id text, p_stock integer, p_date date)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  item public.products%rowtype;
  today_date date := p_date;
  previous public.daily_stock%rowtype;
begin
  if public.current_daily_bread_role() is distinct from 'staff' then raise exception 'Only staff can update stock.'; end if;
  if p_stock is not null and p_stock < 0 then raise exception 'Stock cannot be negative.'; end if;
  select * into item from public.products where id = p_product_id for update;
  if not found then raise exception 'Menu item not found.'; end if;
  update public.products set stock = p_stock where id = p_product_id;
  if p_stock is null then
    delete from public.daily_stock where date = today_date and product_id = p_product_id;
  else
    select * into previous from public.daily_stock where date = today_date and product_id = p_product_id for update;
    insert into public.daily_stock(date, product_id, name, stock_start, stock_left)
    values (today_date, p_product_id, item.name,
      case when found then greatest(0, previous.stock_start + p_stock - previous.stock_left) else p_stock end,
      p_stock)
    on conflict (date, product_id) do update
      set name = excluded.name, stock_start = excluded.stock_start, stock_left = excluded.stock_left;
  end if;
end
$$;

create or replace function public.start_shop_day(p_date date, p_opening_cash numeric, p_stock_counts jsonb)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  item record;
  current_product public.products%rowtype;
  quantity integer;
  actor_username text;
begin
  if public.current_daily_bread_role() is distinct from 'staff' then raise exception 'Only staff can open the shop day.'; end if;
  if p_opening_cash < 0 then raise exception 'Opening cash cannot be negative.'; end if;
  select username into actor_username from public.profiles where id = auth.uid();
  insert into public.day_sessions(date, opening_cash, opened_by, status)
    values (p_date, p_opening_cash, actor_username, 'open');
  for item in select * from jsonb_to_recordset(p_stock_counts) as x(id text, stock integer) loop
    select * into current_product from public.products where id = item.id for update;
    if not found then raise exception 'Menu item % was not found.', item.id; end if;
    quantity := item.stock;
    update public.products set stock = quantity where id = item.id;
    if quantity is null then
      delete from public.daily_stock where date = p_date and product_id = item.id;
    else
      insert into public.daily_stock(date, product_id, name, stock_start, stock_left)
        values (p_date, item.id, current_product.name, quantity, quantity)
        on conflict (date, product_id) do update
          set name = excluded.name, stock_start = excluded.stock_start, stock_left = excluded.stock_left;
    end if;
  end loop;
end
$$;

create or replace function public.close_shop_day(p_date date, p_closing_cash numeric)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if public.current_daily_bread_role() is distinct from 'staff' then raise exception 'Only staff can close the shop day.'; end if;
  if p_closing_cash < 0 then raise exception 'Closing cash cannot be negative.'; end if;
  update public.day_sessions set status = 'closed', closing_cash = p_closing_cash,
    closed_by = (select username from public.profiles where id = auth.uid()), closed_at = now()
  where date = p_date and status = 'open';
  if not found then raise exception 'There is no open shop day to close.'; end if;
end
$$;

create or replace function public.save_sale(p_sale jsonb)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  new_sale_id uuid := gen_random_uuid();
  sale_date date := (p_sale->>'date')::date;
  item record;
  product public.products%rowtype;
  item_no integer := 0;
  actor_username text;
begin
  if public.current_daily_bread_role() is distinct from 'staff' then raise exception 'Only staff can record sales.'; end if;
  select username into actor_username from public.profiles where id = auth.uid();
  perform 1 from public.day_sessions where date = sale_date and status = 'open' for update;
  if not found then raise exception 'Open the shop day before saving a sale.'; end if;
  if jsonb_typeof(p_sale->'items') <> 'array' or jsonb_array_length(p_sale->'items') = 0 then raise exception 'Sale must have items.'; end if;
  for item in
    select product_id, sum(qty)::integer as qty from jsonb_to_recordset(p_sale->'items') as x(product_id text, qty integer)
    group by product_id order by product_id
  loop
    select * into product from public.products where id = item.product_id for update;
    if not found then raise exception 'Menu item % not found.', item.product_id; end if;
    if product.stock is not null and product.stock < item.qty then raise exception 'Not enough stock for %.', product.name; end if;
  end loop;
  insert into public.transactions(id, date, time, staff, type, discount_type, subtotal, discount, total,
    pay_method, cash, gcash, taken_by, voided)
  values (new_sale_id, sale_date, (p_sale->>'time')::timestamptz, actor_username, p_sale->>'type',
    coalesce(p_sale->>'discount_type', 'None'), (p_sale->>'subtotal')::numeric, (p_sale->>'discount')::numeric,
    (p_sale->>'total')::numeric, coalesce(p_sale->>'pay_method', ''), coalesce((p_sale->>'cash')::numeric, 0),
    coalesce((p_sale->>'gcash')::numeric, 0), coalesce(p_sale->>'taken_by', ''), false);
  for item in
    select product_id, sum(qty)::integer as qty from jsonb_to_recordset(p_sale->'items') as x(product_id text, qty integer)
    group by product_id order by product_id
  loop
    select * into product from public.products where id = item.product_id;
    if product.stock is not null then
      update public.products set stock = stock - item.qty where id = item.product_id;
      update public.daily_stock set stock_left = stock_left - item.qty
        where date = sale_date and product_id = item.product_id;
    end if;
  end loop;
  for item in select * from jsonb_to_recordset(p_sale->'items') as x(product_id text, name text, price numeric, price_at_sale numeric, qty integer) loop
    item_no := item_no + 1;
    insert into public.transaction_items(id, transaction_id, product_id, name, price, price_at_sale, qty)
    values (new_sale_id::text || '-' || item_no, new_sale_id, item.product_id, item.name, item.price,
      coalesce(item.price_at_sale, item.price), item.qty);
  end loop;
  return new_sale_id;
end
$$;

create or replace function public.update_sale(p_sale_id uuid, p_updates jsonb, p_today date)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  old_sale public.transactions%rowtype;
  item record;
  product public.products%rowtype;
  delta integer;
  item_no integer := 0;
  actor_username text;
begin
  if public.current_daily_bread_role() is distinct from 'staff' then raise exception 'Only staff can edit sales.'; end if;
  select username into actor_username from public.profiles where id = auth.uid();
  select * into old_sale from public.transactions where id = p_sale_id for update;
  if not found or old_sale.voided then raise exception 'Sale not found or already deleted.'; end if;
  if jsonb_typeof(p_updates->'items') <> 'array' or jsonb_array_length(p_updates->'items') = 0 then raise exception 'Sale must have at least one item.'; end if;
  for item in
    select product_id, sum(qty)::integer as qty from (
      select product_id, qty from public.transaction_items where transaction_id = p_sale_id
      union all
      select product_id, -qty from jsonb_to_recordset(p_updates->'items') as x(product_id text, qty integer)
    ) differences group by product_id order by product_id
  loop
    delta := -item.qty;
    if delta = 0 then continue; end if;
    select * into product from public.products where id = item.product_id for update;
    if old_sale.date = p_today and product.stock is not null and product.stock - delta < 0 then
      raise exception 'Not enough stock for %.', product.name;
    end if;
  end loop;
  for item in
    select product_id, sum(qty)::integer as qty from (
      select product_id, qty from public.transaction_items where transaction_id = p_sale_id
      union all
      select product_id, -qty from jsonb_to_recordset(p_updates->'items') as x(product_id text, qty integer)
    ) differences group by product_id order by product_id
  loop
    delta := -item.qty;
    if delta = 0 then continue; end if;
    select * into product from public.products where id = item.product_id;
    if old_sale.date = p_today and product.stock is not null then
      update public.products set stock = stock - delta where id = item.product_id;
    end if;
    update public.daily_stock set stock_left = stock_left - delta
      where date = old_sale.date and product_id = item.product_id;
  end loop;
  update public.transactions set
    type = coalesce(p_updates->>'type', type),
    discount_type = coalesce(p_updates->>'discount_type', discount_type),
    subtotal = coalesce((p_updates->>'subtotal')::numeric, subtotal),
    discount = coalesce((p_updates->>'discount')::numeric, discount),
    total = coalesce((p_updates->>'total')::numeric, total),
    pay_method = coalesce(p_updates->>'pay_method', pay_method),
    cash = coalesce((p_updates->>'cash')::numeric, cash),
    gcash = coalesce((p_updates->>'gcash')::numeric, gcash),
    taken_by = coalesce(p_updates->>'taken_by', taken_by),
    updated_by = actor_username,
    updated_at = now()
  where id = p_sale_id;
  delete from public.transaction_items where transaction_id = p_sale_id;
  for item in select * from jsonb_to_recordset(p_updates->'items') as x(product_id text, name text, price numeric, price_at_sale numeric, qty integer) loop
    item_no := item_no + 1;
    insert into public.transaction_items(id, transaction_id, product_id, name, price, price_at_sale, qty)
    values (p_sale_id::text || '-' || item_no, p_sale_id, item.product_id, item.name,
      coalesce(item.price_at_sale, item.price), coalesce(item.price_at_sale, item.price), item.qty);
  end loop;
end
$$;

create or replace function public.void_sale(p_sale_id uuid, p_today date)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  sale public.transactions%rowtype;
  item record;
  actor_username text;
begin
  if public.current_daily_bread_role() is distinct from 'staff' then raise exception 'Only staff can delete sales.'; end if;
  select username into actor_username from public.profiles where id = auth.uid();
  select * into sale from public.transactions where id = p_sale_id for update;
  if not found or sale.voided then raise exception 'Sale not found or already deleted.'; end if;
  for item in select product_id, sum(qty)::integer as qty from public.transaction_items
    where transaction_id = p_sale_id group by product_id
  loop
    if sale.date = p_today then
      update public.products set stock = stock + item.qty where id = item.product_id and stock is not null;
    end if;
    update public.daily_stock set stock_left = stock_left + item.qty
      where date = sale.date and product_id = item.product_id;
  end loop;
  update public.transactions set voided = true, voided_by = actor_username where id = p_sale_id;
end
$$;

revoke all on function public.current_daily_bread_role() from public, anon;
revoke all on function public.save_menu_item(jsonb), public.remove_menu_item(text),
  public.mark_menu_activity_read(text), public.set_product_stock(text, integer, date),
  public.start_shop_day(date, numeric, jsonb), public.close_shop_day(date, numeric),
  public.save_sale(jsonb), public.update_sale(uuid, jsonb, date), public.void_sale(uuid, date)
  from public, anon;
grant execute on function public.current_daily_bread_role() to authenticated;
grant execute on function public.save_menu_item(jsonb), public.remove_menu_item(text),
  public.mark_menu_activity_read(text), public.set_product_stock(text, integer, date),
  public.start_shop_day(date, numeric, jsonb), public.close_shop_day(date, numeric),
  public.save_sale(jsonb), public.update_sale(uuid, jsonb, date), public.void_sale(uuid, date)
  to authenticated;

insert into public.products(id, name, category, price, stock) values
  ('pastry-bread-1', 'Cheese Roll', 'Pastry Bread', 25, null),
  ('pastry-bread-2', 'Spanish Bread', 'Pastry Bread', 25, null),
  ('pastry-bread-3', 'Almond Bun', 'Pastry Bread', 57, null),
  ('pastry-bread-4', 'Almond Cream Bun', 'Pastry Bread', 58, null),
  ('pastry-bread-5', 'Almond Coffee Bun', 'Pastry Bread', 44, null),
  ('pastry-bread-6', 'Biscoff Cream Bread', 'Pastry Bread', 65, null),
  ('pastry-bread-7', 'Coffee Bun', 'Pastry Bread', 48, null),
  ('pastry-bread-8', 'Double Trouble', 'Pastry Bread', 57, null),
  ('pastry-bread-9', 'Ube Cheese Pandesal', 'Pastry Bread', 29, null),
  ('pastry-bread-10', 'Coffee Ball', 'Pastry Bread', 44, null),
  ('pastry-bread-11', 'Pan de Coco', 'Pastry Bread', 39, null),
  ('cinnamon-roll-1', 'Cinnamon Plain', 'Cinnamon Roll', 85, null),
  ('cinnamon-roll-2', 'Oreo Cinnamon', 'Cinnamon Roll', 93, null),
  ('cinnamon-roll-3', 'Blueberry Cinnamon', 'Cinnamon Roll', 110, null),
  ('cinnamon-roll-4', 'Biscoff Cinnamon', 'Cinnamon Roll', 110, null),
  ('cinnamon-roll-5', 'Strawberry Cinnamon', 'Cinnamon Roll', 110, null),
  ('cinnamon-roll-6', 'Nutella Walnut Cinnamon', 'Cinnamon Roll', 93, null),
  ('cinnamon-roll-7', 'Almond Cinnamon', 'Cinnamon Roll', 94, null),
  ('ensaymada-w-filling-1', 'Cream Cheese Ensaymada', 'Ensaymada w/ Filling', 65, null),
  ('ensaymada-w-filling-2', 'Oreo Cream Cheese Ensaymada', 'Ensaymada w/ Filling', 65, null),
  ('ensaymada-w-filling-3', 'Ube Cream Cheese Ensaymada', 'Ensaymada w/ Filling', 65, null),
  ('savory-breads-1', 'Korean Garlic Bun', 'Savory Breads', 69, null),
  ('savory-breads-2', 'Pork Floss Bun', 'Savory Breads', 57, null),
  ('savory-breads-3', 'Ham N Cheese Bun', 'Savory Breads', 56, null),
  ('savory-breads-4', 'Sausage Bun', 'Savory Breads', 59, null),
  ('savory-breads-5', 'Floss Roll', 'Savory Breads', 55, null),
  ('savory-breads-6', 'Tuna Bread', 'Savory Breads', 48, null),
  ('pie-1', 'Buko Pie', 'Pie', 289, null),
  ('pie-2', 'Bube Pie (Ube+Buko)', 'Pie', 360, null),
  ('loaf-1', 'Japanese Milk Loaf Bread', 'Loaf', 150, null)
on conflict (id) do nothing;
