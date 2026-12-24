-- Run against a disposable local database after migrations.
begin;
do $test$
declare
  pid uuid := gen_random_uuid();
  one uuid := gen_random_uuid();
  two uuid := gen_random_uuid();
  lines jsonb;
  fee integer;
  conflict jsonb;
begin
  select case when 100 >= free_shipping_over_ore then 0 else shipping_fee_ore end into strict fee from public.store_settings;
  insert into public.products(id,name,slug,price_ore,stock) values(pid,'fixture',pid::text,100,1);
  insert into public.orders(id,order_number,email,first_name,last_name,address_line1,postal_code,city,subtotal_ore,shipping_ore,total_ore)
    overriding system value select id,n,'a@example.invalid','test','test','test','12345','test',100,fee,100+fee from (values(one,-1),(two,-2)) x(id,n);
  lines := jsonb_build_array(jsonb_build_object('product_id',pid,'quantity',1,'unit_price_ore',100));
  if public.reserve_checkout(one,'pi_fixture1',lines) is not null then raise exception 'initial hold'; end if;
  conflict := public.reserve_checkout(two,'pi_fixture2',lines);
  if conflict->>'available' is distinct from '0' then raise exception 'second hold'; end if;
  begin
    update public.products set stock=0 where id=pid;
    raise exception 'unexpected stock write';
  exception when others then if sqlerrm <> 'Stock reserved by pending checkout' then raise; end if; end;
  update public.orders set status='cancelled' where id=one;
  perform public.reserve_checkout(two,'pi_fixture2',lines);
  begin
    perform public.complete_order('pi_fixture2',1);
    raise exception 'unexpected price';
  exception when others then if sqlerrm <> 'Payment mismatch' then raise; end if; end;
  perform public.complete_order('pi_fixture2',100+fee);
  perform public.complete_order('pi_fixture2',100+fee);
  if (select stock from public.products where id=pid) <> 0 or (select status from public.orders where id=two) <> 'paid' then raise exception 'completion'; end if;
end $test$;
rollback;
