-- NearKart Rider earnings: 100% of the buyer-paid delivery charge belongs to the assigned rider.
-- Credits are created only in the same transaction as successful buyer OTP verification.

create table if not exists private.rider_earnings (
  order_id text primary key references public.orders(id) on delete restrict,
  rider_id uuid not null references auth.users(id) on delete restrict,
  shop_id text not null references public.shops(id) on delete restrict,
  delivery_charge numeric(12,2) not null default 0 check (delivery_charge >= 0),
  rider_earning numeric(12,2) not null default 0 check (rider_earning >= 0 and rider_earning = delivery_charge),
  commission_amount numeric(12,2) not null default 0 check (commission_amount = 0),
  earned_at timestamptz not null default now()
);

create index if not exists rider_earnings_rider_earned_at_idx
  on private.rider_earnings (rider_id, earned_at desc);

alter table private.rider_earnings enable row level security;
revoke all on table private.rider_earnings from public, anon, authenticated;

insert into private.rider_earnings
  (order_id, rider_id, shop_id, delivery_charge, rider_earning, commission_amount, earned_at)
select o.id, o.assigned_rider_id, o.shop_id,
       case when lower(coalesce(o.delivery_type,'')) = 'delivery'
            then greatest(coalesce(o.delivery_charge, o.delivery_fee, 0), 0)
            else 0 end,
       case when lower(coalesce(o.delivery_type,'')) = 'delivery'
            then greatest(coalesce(o.delivery_charge, o.delivery_fee, 0), 0)
            else 0 end,
       0, coalesce(o.updated_at, now())
from public.orders o
where o.status = 'delivered'
  and o.assigned_rider_id is not null
on conflict (order_id) do nothing;

create or replace function public.rider_verify_delivery_otp(p_order_id text, p_otp text)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  u uuid := auth.uid();
  o public.orders;
  sec private.order_delivery_secrets;
  v_earning numeric(12,2);
begin
  if u is null or length(coalesce(p_otp,'')) <> 6 then
    return jsonb_build_object('success',false,'message','Enter the 6-digit buyer OTP');
  end if;

  select * into o
  from public.orders
  where id = p_order_id and assigned_rider_id = u
  for update;

  if not found then
    return jsonb_build_object('success',false,'message','This delivery is not assigned to your rider account');
  end if;

  if o.status <> 'out_for_delivery' then
    return jsonb_build_object('success',false,'message','Confirm parcel pickup before delivery verification');
  end if;

  select * into sec
  from private.order_delivery_secrets
  where order_id = p_order_id
  for update;

  if not found or sec.expires_at <= now() or sec.verified_at is not null then
    return jsonb_build_object('success',false,'message','OTP is expired or already used. Ask the buyer to contact support.');
  end if;

  if sec.attempt_count >= 5 then
    return jsonb_build_object('success',false,'message','Too many incorrect attempts. Ask the buyer to contact support.');
  end if;

  if sec.delivery_otp <> p_otp then
    update private.order_delivery_secrets
       set attempt_count = attempt_count + 1
     where order_id = p_order_id;
    return jsonb_build_object('success',false,'message','Incorrect OTP','attempts_remaining',4-sec.attempt_count);
  end if;

  update private.order_delivery_secrets
     set verified_at = now()
   where order_id = p_order_id;

  update public.orders
     set status = 'delivered',
         status_timeline = coalesce(status_timeline,'[]'::jsonb)
           || jsonb_build_array(jsonb_build_object(
                'status','delivered',
                'timestamp',now(),
                'reason','Verified by delivery partner OTP'
              )),
         updated_at = now()
   where id = p_order_id;

  v_earning := case
    when lower(coalesce(o.delivery_type,'')) = 'delivery'
      then greatest(coalesce(o.delivery_charge, o.delivery_fee, 0), 0)::numeric(12,2)
    else 0::numeric(12,2)
  end;

  insert into private.rider_earnings
    (order_id, rider_id, shop_id, delivery_charge, rider_earning, commission_amount, earned_at)
  values
    (o.id, u, o.shop_id, v_earning, v_earning, 0, now())
  on conflict (order_id) do nothing;

  update public.delivery_partner_profiles
     set total_deliveries = total_deliveries + 1,
         updated_at = now()
   where user_id = u;

  return jsonb_build_object(
    'success',true,
    'order_id',p_order_id,
    'status','delivered',
    'delivery_charge',v_earning,
    'rider_earning',v_earning,
    'near_kart_commission',0
  );
end;
$function$;

create or replace function public.rider_get_my_earnings()
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  u uuid := auth.uid();
  v_today_start timestamptz;
  v_week_start timestamptz;
  v_month_start timestamptz;
  v_total numeric(12,2);
  v_today numeric(12,2);
  v_week numeric(12,2);
  v_month numeric(12,2);
  v_count bigint;
  v_history jsonb;
begin
  if u is null or not exists (
    select 1 from public.profiles where id = u and role = 'rider'
  ) then
    raise exception 'Rider account required';
  end if;

  v_today_start := (date_trunc('day', now() at time zone 'Asia/Kolkata')) at time zone 'Asia/Kolkata';
  v_week_start := (date_trunc('week', now() at time zone 'Asia/Kolkata')) at time zone 'Asia/Kolkata';
  v_month_start := (date_trunc('month', now() at time zone 'Asia/Kolkata')) at time zone 'Asia/Kolkata';

  select
    coalesce(sum(e.rider_earning),0)::numeric(12,2),
    coalesce(sum(e.rider_earning) filter (where e.earned_at >= v_today_start),0)::numeric(12,2),
    coalesce(sum(e.rider_earning) filter (where e.earned_at >= v_week_start),0)::numeric(12,2),
    coalesce(sum(e.rider_earning) filter (where e.earned_at >= v_month_start),0)::numeric(12,2),
    count(*)
  into v_total, v_today, v_week, v_month, v_count
  from private.rider_earnings e
  where e.rider_id = u;

  select coalesce(jsonb_agg(x.row_data order by x.earned_at desc),'[]'::jsonb)
    into v_history
  from (
    select
      e.earned_at,
      jsonb_build_object(
        'order_id',e.order_id,
        'shop_name',coalesce(s.name,'NearKart shop'),
        'delivery_charge',e.delivery_charge,
        'rider_earning',e.rider_earning,
        'commission_amount',e.commission_amount,
        'earned_at',e.earned_at
      ) as row_data
    from private.rider_earnings e
    left join public.shops s on s.id = e.shop_id
    where e.rider_id = u
    order by e.earned_at desc
    limit 50
  ) x;

  return jsonb_build_object(
    'total_earned',v_total,
    'today_earned',v_today,
    'week_earned',v_week,
    'month_earned',v_month,
    'completed_deliveries',v_count,
    'rider_share_percent',100,
    'near_kart_commission',0,
    'history',v_history
  );
end;
$function$;

revoke all on function public.rider_get_my_earnings() from public, anon;
grant execute on function public.rider_get_my_earnings() to authenticated;
revoke all on function public.rider_verify_delivery_otp(text,text) from public, anon;
grant execute on function public.rider_verify_delivery_otp(text,text) to authenticated;
