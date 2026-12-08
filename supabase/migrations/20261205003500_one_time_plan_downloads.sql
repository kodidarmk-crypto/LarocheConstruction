-- One non-expiring download token per paid order. The raw token is never stored.
ALTER TABLE public.plan_orders
  ADD COLUMN IF NOT EXISTS download_token_hash text,
  ADD COLUMN IF NOT EXISTS downloaded_at timestamptz;

DO $download_token_constraint$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.plan_orders'::regclass
      AND conname = 'plan_orders_download_token_hash_format'
  ) THEN
    ALTER TABLE public.plan_orders
      ADD CONSTRAINT plan_orders_download_token_hash_format
      CHECK (download_token_hash IS NULL OR download_token_hash ~ '^[a-f0-9]{64}$');
  END IF;
END;
$download_token_constraint$;

CREATE OR REPLACE FUNCTION public.claim_plan_download(
  p_order_id uuid,
  p_token_hash text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_order public.plan_orders%rowtype;
  v_pdf_path text;
  v_claimed_at timestamptz;
BEGIN
  IF p_order_id IS NULL OR p_token_hash IS NULL OR p_token_hash !~ '^[a-f0-9]{64}$' THEN
    RETURN jsonb_build_object('accepted', false, 'reason', 'invalid_link');
  END IF;

  SELECT * INTO v_order
  FROM public.plan_orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND
     OR v_order.status <> 'paid'
     OR v_order.download_token_hash IS DISTINCT FROM p_token_hash
     OR v_order.downloaded_at IS NOT NULL THEN
    RETURN jsonb_build_object('accepted', false, 'reason', 'invalid_or_used_link');
  END IF;

  SELECT pdf_path INTO v_pdf_path
  FROM public.plans
  WHERE id = v_order.plan_id;

  IF v_pdf_path IS NULL OR char_length(v_pdf_path) = 0 THEN
    RETURN jsonb_build_object('accepted', false, 'reason', 'file_unavailable');
  END IF;

  v_claimed_at := clock_timestamp();
  UPDATE public.plan_orders
  SET downloaded_at = v_claimed_at
  WHERE id = v_order.id AND downloaded_at IS NULL;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('accepted', false, 'reason', 'already_used');
  END IF;

  RETURN jsonb_build_object(
    'accepted', true,
    'pdf_path', v_pdf_path,
    'claimed_at', v_claimed_at
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.release_plan_download(
  p_order_id uuid,
  p_token_hash text,
  p_claimed_at timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_released boolean := false;
BEGIN
  IF p_order_id IS NULL OR p_token_hash IS NULL OR p_token_hash !~ '^[a-f0-9]{64}$' OR p_claimed_at IS NULL THEN
    RETURN jsonb_build_object('released', false);
  END IF;

  UPDATE public.plan_orders
  SET downloaded_at = NULL
  WHERE id = p_order_id
    AND status = 'paid'
    AND download_token_hash = p_token_hash
    AND downloaded_at = p_claimed_at;
  v_released := FOUND;

  RETURN jsonb_build_object('released', v_released);
END;
$$;

REVOKE ALL ON FUNCTION public.claim_plan_download(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.release_plan_download(uuid, text, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_plan_download(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.release_plan_download(uuid, text, timestamptz) TO service_role;
