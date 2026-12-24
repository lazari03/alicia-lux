-- Pending orders with an attached intent hold inventory until paid or
-- confirmed cancelled. Never release inventory on a local timeout alone.
alter table public.orders add column if not exists hold_until timestamptz;
create index if not exists orders_hold_expiry on public.orders(hold_until)
  where status = 'pending' and hold_until is not null;
create index if not exists order_items_product_order on public.order_items(product_id, order_id);

create or replace function public.held_units(p_product uuid)
returns bigint language sql volatile security definer set search_path = '' as $$
  select coalesce(sum(i.quantity), 0) from public.order_items i
  join public.orders o on o.id = i.order_id
  where i.product_id = p_product and o.status = 'pending'
    and o.stripe_payment_intent_id is not null;
$$;

create or replace function public.reserve_checkout(p_order uuid, p_intent text, p_lines jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  ord public.orders;
  item record;
  product public.products;
  config public.store_settings;
  available bigint;
  subtotal bigint := 0;
  shipping integer;
begin
  select * into strict ord from public.orders where id = p_order for update;
  if ord.status <> 'pending' or ord.stripe_payment_intent_id is not null
     or ord.currency <> 'sek' or coalesce(p_intent,'') = ''
     or coalesce(jsonb_array_length(p_lines),0) not between 1 and 50
     or exists(select 1 from public.order_items where order_id = p_order)
  then raise exception 'Invalid checkout state'; end if;

  -- Consistent lock order for multi-item carts. Read holds in a separate
  -- statement after waiting on each row, under READ COMMITTED.
  for item in
    select product_id, sum(quantity) as qty, min(unit_price_ore) as price
    from jsonb_to_recordset(p_lines) as l(product_id uuid, quantity integer, unit_price_ore integer)
    group by product_id order by product_id
  loop
    select * into product from public.products where id = item.product_id for update;
    if not found or not product.active then
      return jsonb_build_object('productId', item.product_id, 'available', 0);
    end if;
    available := product.stock - public.held_units(product.id);
    if item.qty > available then
      return jsonb_build_object('productId', product.id, 'available', greatest(available,0));
    end if;
    if item.qty is null or item.qty not between 1 and 99 or product.price_ore is distinct from item.price
    then raise exception 'Cart changed'; end if;
    subtotal := subtotal + item.qty * product.price_ore;
  end loop;
  select * into strict config from public.store_settings where id for share;
  shipping := case when subtotal >= config.free_shipping_over_ore then 0 else config.shipping_fee_ore end;
  if subtotal <> ord.subtotal_ore or shipping <> ord.shipping_ore or subtotal + shipping <> ord.total_ore
  then raise exception 'Checkout total changed'; end if;

  insert into public.order_items(order_id, product_id, name, image, unit_price_ore, quantity)
    select p_order, p.id, p.name || coalesce(' — ' || nullif(p.subtitle,''),''), p.images[1], p.price_ore, l.qty
    from (select product_id, sum(quantity)::integer qty
          from jsonb_to_recordset(p_lines) as x(product_id uuid, quantity integer) group by product_id) l
    join public.products p on p.id = l.product_id;
  update public.orders set stripe_payment_intent_id = p_intent, hold_until = now() + interval '20 minutes'
    where id = p_order;
  return null;
end $$;

create or replace function public.complete_order(p_payment_intent text, p_amount integer)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  ord public.orders;
  item record;
  subtotal bigint := 0;
begin
  select * into ord from public.orders where stripe_payment_intent_id = p_payment_intent for update;
  if not found then raise exception 'No order for payment intent %', p_payment_intent; end if;
  if ord.total_ore is distinct from p_amount or ord.currency <> 'sek' then raise exception 'Payment mismatch'; end if;
  if ord.status <> 'pending' then return ord.id; end if;
  -- The status and stock changes commit together. Exclude our own hold.
  update public.orders set status = 'paid', paid_at = now(), hold_until = null where id = ord.id;
  for item in
    select product_id, sum(quantity)::integer qty, sum(quantity::bigint * unit_price_ore) amount
    from public.order_items where order_id = ord.id group by product_id order by product_id
  loop
    update public.products set stock = stock - item.qty where id = item.product_id and stock >= item.qty;
    if not found then raise exception 'Missing or insufficient inventory'; end if;
    subtotal := subtotal + item.amount;
  end loop;
  if subtotal = 0 or subtotal <> ord.subtotal_ore or subtotal + ord.shipping_ore <> ord.total_ore
  then raise exception 'Order line mismatch'; end if;
  return ord.id;
end $$;

create or replace function public.protect_checkout_stock()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if public.held_units(old.id) > 0 then raise exception 'Product reserved by pending checkout'; end if;
    return old;
  end if;
  if new.stock < public.held_units(old.id) then raise exception 'Stock reserved by pending checkout'; end if;
  return new;
end $$;
drop trigger if exists protect_checkout_stock on public.products;
create trigger protect_checkout_stock before delete or update of stock on public.products
  for each row execute function public.protect_checkout_stock();

revoke all on function public.reserve_checkout(uuid,text,jsonb), public.held_units(uuid),
  public.complete_order(text,integer), public.protect_checkout_stock() from public, anon, authenticated;
grant execute on function public.reserve_checkout(uuid,text,jsonb), public.complete_order(text,integer) to service_role;
