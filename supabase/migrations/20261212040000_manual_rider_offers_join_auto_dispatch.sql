-- Ensure seller-selected rider offers enter the same sequential dispatch queue as auto-assigned offers.
-- This lets a rejection immediately notify the next eligible rider and lets the cron retry after expiry.
CREATE OR REPLACE FUNCTION public.seller_request_delivery_partner(p_order_id text, p_rider_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_order public.orders;
  v_shop public.shops;
  v_req public.delivery_assignment_requests;
  v_eligible jsonb;
  v_radius numeric;
BEGIN
  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR NOT EXISTS (
    SELECT 1 FROM public.shops WHERE id = v_order.shop_id AND owner_id = v_uid
  ) THEN
    RAISE EXCEPTION 'Order not found or unauthorized';
  END IF;

  IF lower(v_order.delivery_type) <> 'delivery'
     OR v_order.status NOT IN ('accepted','preparing','out_for_delivery') THEN
    RAISE EXCEPTION 'Only active home-delivery orders can be offered to a rider';
  END IF;
  IF v_order.assigned_rider_id IS NOT NULL THEN
    RAISE EXCEPTION 'A rider is already assigned';
  END IF;

  UPDATE public.delivery_assignment_requests
     SET status = 'expired', responded_at = coalesce(responded_at, now())
   WHERE order_id = p_order_id AND status = 'pending' AND expires_at <= now();

  IF EXISTS (
    SELECT 1 FROM public.delivery_assignment_requests
     WHERE order_id = p_order_id AND status = 'pending' AND expires_at > now()
  ) THEN
    RAISE EXCEPTION 'A rider request is already waiting for a response';
  END IF;

  v_eligible := public.seller_find_route_eligible_riders(p_order_id);
  IF NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(coalesce(v_eligible->'riders','[]'::jsonb)) r
     WHERE r->>'rider_id' = p_rider_id::text
  ) THEN
    RAISE EXCEPTION 'This rider is no longer available or near the pickup route. Refresh the rider list.';
  END IF;

  SELECT * INTO v_shop FROM public.shops WHERE id = v_order.shop_id;
  v_radius := greatest(0.5, least(coalesce(v_shop.delivery_radius_km, 5), 100));

  INSERT INTO public.delivery_assignment_requests(order_id, shop_id, rider_id, requested_by)
  VALUES (p_order_id, v_order.shop_id, p_rider_id, v_uid)
  RETURNING * INTO v_req;

  -- Manual seller offers must also be tracked by the dispatch queue.
  -- On rejection dispatch_next_order_rider() can immediately offer the next rider.
  -- On timeout advance_due_delivery_assignments() will continue the same queue.
  INSERT INTO public.delivery_auto_dispatch(
    order_id, shop_id, requested_by, status, radius_km,
    current_request_id, next_attempt_at, started_at, updated_at
  )
  VALUES (
    p_order_id, v_order.shop_id, v_uid, 'searching', v_radius,
    v_req.id, v_req.expires_at, now(), now()
  )
  ON CONFLICT (order_id) DO UPDATE
    SET requested_by = EXCLUDED.requested_by,
        status = 'searching',
        radius_km = EXCLUDED.radius_km,
        current_request_id = EXCLUDED.current_request_id,
        next_attempt_at = EXCLUDED.next_attempt_at,
        updated_at = now();

  INSERT INTO public.notifications(user_id, type, title, body, data, dedupe_key)
  VALUES (
    p_rider_id, 'rider_delivery_offer', 'New delivery request · NearKart',
    'A nearby shop has offered you a delivery. Accept or reject within 2 minutes.',
    jsonb_build_object('request_id',v_req.id,'order_id',p_order_id,'shop_id',v_order.shop_id,'role','rider'),
    'delivery-offer:' || v_req.id::text
  )
  ON CONFLICT (dedupe_key) DO NOTHING;

  RETURN jsonb_build_object(
    'success', true, 'request_id', v_req.id,
    'expires_at', v_req.expires_at, 'status', 'pending'
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.seller_request_delivery_partner(text, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.seller_request_delivery_partner(text, uuid) TO authenticated;
