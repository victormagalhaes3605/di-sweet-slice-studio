-- Adds Asaas payment tracking to bakery_orders without touching existing rows.
ALTER TABLE public.bakery_orders
  ADD COLUMN IF NOT EXISTS asaas_customer_id text,
  ADD COLUMN IF NOT EXISTS asaas_payment_id text,
  ADD COLUMN IF NOT EXISTS asaas_invoice_url text,
  ADD COLUMN IF NOT EXISTS pix_qr_code text,
  ADD COLUMN IF NOT EXISTS pix_copy_paste text,
  ADD COLUMN IF NOT EXISTS paid_at timestamptz;

-- Table-level privileges cover the newly added columns for the service role.
GRANT ALL ON public.bakery_orders TO service_role;

-- Speeds up locating an order from an Asaas webhook event by payment id.
-- (Lookups by code already use the existing UNIQUE index on bakery_orders.code.)
CREATE INDEX IF NOT EXISTS bakery_orders_asaas_payment_id_idx
  ON public.bakery_orders (asaas_payment_id);
