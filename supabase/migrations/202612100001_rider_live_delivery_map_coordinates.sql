-- Add saved pickup and buyer GPS coordinates to the Rider's assigned-delivery RPC.
-- Run this migration in the same Supabase project used by the NearKart Rider app.
CREATE OR REPLACE FUNCTION public.rider_get_my_deliveries()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=''
AS $$
DECLARE u uuid:=auth.uid();
BEGIN
 IF u IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=u AND role='rider') THEN
   RAISE EXCEPTION 'Rider account required';
 END IF;
 RETURN coalesce((
   SELECT jsonb_agg(jsonb_build_object(
     'order_id',o.id,
     'status',o.status,
     'created_at',o.created_at,
     'assigned_at',o.rider_assigned_at,
     'shop_id',o.shop_id,
     'shop_name',s.name,
     'shop_address',s.address,
     'shop_area',s.area,
     'shop_phone',s.phone,
     'shop_latitude',s.latitude,
     'shop_longitude',s.longitude,
     'customer_name',o.customer_name,
     'customer_phone',coalesce(o.customer_phone,o.phone),
     'customer_address',coalesce(o.customer_address,o.address),
     'delivery_area',o.delivery_area,
     'buyer_latitude',o.customer_latitude,
     'buyer_longitude',o.customer_longitude,
     'delivery_slot',o.delivery_slot,
     'items',o.items,
     'delivery_type',o.delivery_type
   ) ORDER BY CASE WHEN o.status='delivered' THEN 1 ELSE 0 END,o.rider_assigned_at DESC)
   FROM public.orders o
   JOIN public.shops s ON s.id=o.shop_id
   WHERE o.assigned_rider_id=u AND o.status<>'cancelled'
 ),'[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.rider_get_my_deliveries() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rider_get_my_deliveries() TO authenticated;
