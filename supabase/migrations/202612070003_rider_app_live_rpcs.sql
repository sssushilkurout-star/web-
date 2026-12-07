ALTER TABLE public.delivery_partner_profiles
  ADD COLUMN IF NOT EXISTS last_latitude double precision,
  ADD COLUMN IF NOT EXISTS last_longitude double precision,
  ADD COLUMN IF NOT EXISTS last_location_at timestamptz;
ALTER TABLE private.order_delivery_secrets
  ADD COLUMN IF NOT EXISTS attempt_count integer NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION public.rider_register_profile(p_name text,p_phone text,p_vehicle_type text DEFAULT NULL,p_vehicle_number text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE u uuid:=auth.uid(); c text;
BEGIN
 IF u IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=u AND role='rider') THEN
   RAISE EXCEPTION 'This email is not registered as a NearKart Rider account. Please create a separate rider account.';
 END IF;
 IF length(btrim(coalesce(p_name,'')))<2 THEN RAISE EXCEPTION 'Enter your full name'; END IF;
 UPDATE public.profiles SET name=btrim(p_name),phone=coalesce(nullif(btrim(coalesce(p_phone,'')),''),phone),updated_at=now() WHERE id=u;
 INSERT INTO public.delivery_partner_profiles(user_id,vehicle_type,vehicle_number)
 VALUES(u,nullif(btrim(coalesce(p_vehicle_type,'')),''),nullif(btrim(coalesce(p_vehicle_number,'')),''))
 ON CONFLICT(user_id) DO UPDATE SET
  vehicle_type=coalesce(nullif(btrim(coalesce(p_vehicle_type,'')),''),public.delivery_partner_profiles.vehicle_type),
  vehicle_number=coalesce(nullif(btrim(coalesce(p_vehicle_number,'')),''),public.delivery_partner_profiles.vehicle_number),
  updated_at=now();
 SELECT rider_code INTO c FROM public.delivery_partner_profiles WHERE user_id=u;
 RETURN jsonb_build_object('success',true,'rider_code',c,'verification_status',(SELECT verification_status FROM public.delivery_partner_profiles WHERE user_id=u));
END; $$;

CREATE OR REPLACE FUNCTION public.rider_get_my_profile()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE u uuid:=auth.uid(); result jsonb;
BEGIN
 IF u IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=u AND role='rider') THEN
   RAISE EXCEPTION 'Rider account required. Please sign in with your NearKart Rider email.';
 END IF;
 SELECT jsonb_build_object(
  'registered',dp.user_id IS NOT NULL,'id',p.id,'name',p.name,'phone',p.phone,
  'email',(SELECT email FROM auth.users WHERE id=u),'rider_code',dp.rider_code,
  'verification_status',dp.verification_status,'online_status',dp.online_status,
  'vehicle_type',dp.vehicle_type,'vehicle_number',dp.vehicle_number,
  'rating',coalesce(dp.rating,0),'rating_count',coalesce(dp.rating_count,0),
  'total_deliveries',coalesce(dp.total_deliveries,0),
  'completed_deliveries',(SELECT count(*) FROM public.orders o WHERE o.assigned_rider_id=u AND o.status='delivered'),
  'cancelled_deliveries',(SELECT count(*) FROM public.orders o WHERE o.assigned_rider_id=u AND o.status='cancelled'),
  'active_deliveries',(SELECT count(*) FROM public.orders o WHERE o.assigned_rider_id=u AND o.status IN ('accepted','preparing','out_for_delivery')),
  'shops',coalesce((SELECT jsonb_agg(jsonb_build_object('shop_id',sp.shop_id,'shop_name',s.name,'area',s.area,'status',sp.status,'requested_at',sp.requested_at) ORDER BY sp.requested_at DESC)
    FROM public.shop_delivery_partners sp JOIN public.shops s ON s.id=sp.shop_id WHERE sp.rider_id=u),'[]'::jsonb)
 ) INTO result FROM public.profiles p LEFT JOIN public.delivery_partner_profiles dp ON dp.user_id=p.id WHERE p.id=u;
 RETURN result;
END; $$;

CREATE OR REPLACE FUNCTION public.rider_list_available_shops(p_search text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE u uuid:=auth.uid(); q text:=nullif(btrim(coalesce(p_search,'')),'');
BEGIN
 IF u IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=u AND role='rider') THEN RAISE EXCEPTION 'Rider account required'; END IF;
 RETURN coalesce((SELECT jsonb_agg(jsonb_build_object(
   'shop_id',s.id,'name',s.name,'area',s.area,'address',s.address,'category',s.category,
   'is_open',s.is_open,'delivery_radius_km',s.delivery_radius_km,
   'distance_km',CASE WHEN dp.last_latitude IS NOT NULL AND dp.last_longitude IS NOT NULL AND s.latitude IS NOT NULL AND s.longitude IS NOT NULL
    THEN round((6371*2*asin(sqrt(least(1,power(sin(radians((s.latitude-dp.last_latitude)/2)),2)+cos(radians(dp.last_latitude))*cos(radians(s.latitude))*power(sin(radians((s.longitude-dp.last_longitude)/2)),2)))))::numeric,1) ELSE NULL END,
   'request_status',sp.status
  ) ORDER BY s.name)
  FROM public.shops s LEFT JOIN public.delivery_partner_profiles dp ON dp.user_id=u
  LEFT JOIN public.shop_delivery_partners sp ON sp.shop_id=s.id AND sp.rider_id=u
  WHERE s.approval_status='approved' AND s.is_active IS TRUE AND s.delivery_enabled IS TRUE
   AND (q IS NULL OR s.name ILIKE '%'||q||'%' OR coalesce(s.area,'') ILIKE '%'||q||'%')
 ),'[]'::jsonb);
END; $$;

CREATE OR REPLACE FUNCTION public.rider_update_location(p_latitude double precision,p_longitude double precision)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE u uuid:=auth.uid();
BEGIN
 IF u IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=u AND role='rider') THEN RAISE EXCEPTION 'Rider account required'; END IF;
 IF p_latitude NOT BETWEEN -90 AND 90 OR p_longitude NOT BETWEEN -180 AND 180 THEN RAISE EXCEPTION 'Invalid coordinates'; END IF;
 UPDATE public.delivery_partner_profiles SET last_latitude=p_latitude,last_longitude=p_longitude,last_location_at=now(),last_seen_at=now(),updated_at=now() WHERE user_id=u;
 IF NOT FOUND THEN RAISE EXCEPTION 'Complete rider registration first'; END IF;
 RETURN jsonb_build_object('success',true,'updated_at',now());
END; $$;

CREATE OR REPLACE FUNCTION public.rider_get_my_deliveries()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE u uuid:=auth.uid();
BEGIN
 IF u IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=u AND role='rider') THEN RAISE EXCEPTION 'Rider account required'; END IF;
 RETURN coalesce((SELECT jsonb_agg(jsonb_build_object(
   'order_id',o.id,'status',o.status,'created_at',o.created_at,'assigned_at',o.rider_assigned_at,
   'shop_id',o.shop_id,'shop_name',s.name,'shop_address',s.address,'shop_area',s.area,'shop_phone',s.phone,
   'customer_name',o.customer_name,'customer_phone',coalesce(o.customer_phone,o.phone),
   'customer_address',coalesce(o.customer_address,o.address),'delivery_area',o.delivery_area,
   'delivery_slot',o.delivery_slot,'items',o.items,'delivery_type',o.delivery_type
  ) ORDER BY CASE WHEN o.status='delivered' THEN 1 ELSE 0 END,o.rider_assigned_at DESC)
  FROM public.orders o JOIN public.shops s ON s.id=o.shop_id
  WHERE o.assigned_rider_id=u AND o.status<>'cancelled'),'[]'::jsonb);
END; $$;

CREATE OR REPLACE FUNCTION public.rider_mark_picked_up(p_order_id text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE u uuid:=auth.uid(); o public.orders;
BEGIN
 SELECT * INTO o FROM public.orders WHERE id=p_order_id AND assigned_rider_id=u FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'This delivery is not assigned to your rider account'; END IF;
 IF o.status='out_for_delivery' THEN RETURN jsonb_build_object('success',true,'status','out_for_delivery'); END IF;
 IF o.status NOT IN ('accepted','preparing') THEN RAISE EXCEPTION 'The shop has not prepared this order for pickup yet'; END IF;
 UPDATE public.orders SET status='out_for_delivery',
  status_timeline=coalesce(status_timeline,'[]'::jsonb)||jsonb_build_array(jsonb_build_object('status','out_for_delivery','timestamp',now(),'reason','Picked up by assigned delivery partner')),
  updated_at=now() WHERE id=p_order_id;
 RETURN jsonb_build_object('success',true,'status','out_for_delivery');
END; $$;

CREATE OR REPLACE FUNCTION public.rider_set_online_status(p_online boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE u uuid:=auth.uid();
BEGIN
 IF u IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=u AND role='rider') THEN RAISE EXCEPTION 'Rider account required'; END IF;
 IF coalesce(p_online,false) AND NOT EXISTS(
  SELECT 1 FROM public.delivery_partner_profiles dp JOIN public.shop_delivery_partners sp ON sp.rider_id=dp.user_id
  WHERE dp.user_id=u AND dp.verification_status='verified' AND sp.status='approved'
 ) THEN RAISE EXCEPTION 'Wait for a shop to approve your rider request before going online'; END IF;
 UPDATE public.delivery_partner_profiles SET online_status=coalesce(p_online,false),last_seen_at=now(),updated_at=now() WHERE user_id=u;
 IF NOT FOUND THEN RAISE EXCEPTION 'Complete rider registration first'; END IF;
 RETURN jsonb_build_object('success',true,'online',coalesce(p_online,false));
END; $$;

CREATE OR REPLACE FUNCTION public.rider_verify_delivery_otp(p_order_id text,p_otp text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE u uuid:=auth.uid(); o public.orders; sec private.order_delivery_secrets;
BEGIN
 IF u IS NULL OR length(coalesce(p_otp,''))<>6 THEN RETURN jsonb_build_object('success',false,'message','Enter the 6-digit buyer OTP'); END IF;
 SELECT * INTO o FROM public.orders WHERE id=p_order_id AND assigned_rider_id=u FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('success',false,'message','This delivery is not assigned to your rider account'); END IF;
 IF o.status<>'out_for_delivery' THEN RETURN jsonb_build_object('success',false,'message','Confirm parcel pickup before delivery verification'); END IF;
 SELECT * INTO sec FROM private.order_delivery_secrets WHERE order_id=p_order_id FOR UPDATE;
 IF NOT FOUND OR sec.expires_at<=now() OR sec.verified_at IS NOT NULL THEN RETURN jsonb_build_object('success',false,'message','OTP is expired or already used. Ask the buyer to contact support.'); END IF;
 IF sec.attempt_count>=5 THEN RETURN jsonb_build_object('success',false,'message','Too many incorrect attempts. Ask the buyer to contact support.'); END IF;
 IF sec.delivery_otp<>p_otp THEN
  UPDATE private.order_delivery_secrets SET attempt_count=attempt_count+1 WHERE order_id=p_order_id;
  RETURN jsonb_build_object('success',false,'message','Incorrect OTP','attempts_remaining',4-sec.attempt_count);
 END IF;
 UPDATE private.order_delivery_secrets SET verified_at=now() WHERE order_id=p_order_id;
 UPDATE public.orders SET status='delivered',
  status_timeline=coalesce(status_timeline,'[]'::jsonb)||jsonb_build_array(jsonb_build_object('status','delivered','timestamp',now(),'reason','Verified by delivery partner OTP')),
  updated_at=now() WHERE id=p_order_id;
 UPDATE public.delivery_partner_profiles SET total_deliveries=total_deliveries+1,updated_at=now() WHERE user_id=u;
 RETURN jsonb_build_object('success',true,'order_id',p_order_id,'status','delivered');
END; $$;

REVOKE ALL ON FUNCTION public.rider_register_profile(text,text,text,text),public.rider_get_my_profile(),public.rider_list_available_shops(text),public.rider_update_location(double precision,double precision),public.rider_get_my_deliveries(),public.rider_mark_picked_up(text),public.rider_set_online_status(boolean),public.rider_verify_delivery_otp(text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rider_register_profile(text,text,text,text),public.rider_get_my_profile(),public.rider_list_available_shops(text),public.rider_update_location(double precision,double precision),public.rider_get_my_deliveries(),public.rider_mark_picked_up(text),public.rider_set_online_status(boolean),public.rider_verify_delivery_otp(text,text) TO authenticated;
