-- ============================================================================
-- MÓDULO DE CONTROL DE STOCK Y VENTA EN MOSTRADOR (ARISTASTUDIO)
-- Ejecutar este script en el SQL Editor de Supabase para habilitar
-- la persistencia en la nube de Inventario, Movimientos y Ventas Mostrador.
-- ============================================================================

ALTER TABLE public.perfiles_usuarios
  ADD COLUMN IF NOT EXISTS stock_module_enabled boolean DEFAULT false;

CREATE TABLE IF NOT EXISTS public.stock_items (
  id text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  category text NOT NULL CHECK (category IN ('aluminum', 'glass', 'accessory')),
  item_id text NOT NULL,
  code text NOT NULL DEFAULT '',
  detail text NOT NULL DEFAULT '',
  line text DEFAULT '',
  color_id text DEFAULT '',
  color_name text DEFAULT '',
  quantity numeric NOT NULL DEFAULT 0,
  unit text NOT NULL DEFAULT 'barras',
  min_stock numeric NOT NULL DEFAULT 0,
  bar_length numeric,
  weight_per_meter numeric,
  glass_width numeric,
  glass_height numeric,
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_stock_items_user_cat ON public.stock_items(user_id, category);
CREATE INDEX IF NOT EXISTS idx_stock_items_lookup ON public.stock_items(user_id, category, item_id, line, color_id);

CREATE TABLE IF NOT EXISTS public.stock_movimientos (
  id text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  stock_item_id text NOT NULL,
  category text NOT NULL,
  code text NOT NULL DEFAULT '',
  detail text NOT NULL DEFAULT '',
  line text DEFAULT '',
  color_name text DEFAULT '',
  movement_type text NOT NULL CHECK (movement_type IN ('entrada', 'venta', 'salida_obra', 'ajuste', 'devolucion')),
  delta numeric NOT NULL,
  previous_qty numeric NOT NULL DEFAULT 0,
  new_qty numeric NOT NULL DEFAULT 0,
  unit text NOT NULL DEFAULT 'un',
  note text DEFAULT '',
  reference_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.stock_movimientos
  DROP CONSTRAINT IF EXISTS stock_movimientos_movement_type_check;
ALTER TABLE public.stock_movimientos
  ADD CONSTRAINT stock_movimientos_movement_type_check
  CHECK (movement_type IN ('entrada', 'venta', 'salida_obra', 'ajuste', 'devolucion'));

CREATE INDEX IF NOT EXISTS idx_stock_movimientos_user_date ON public.stock_movimientos(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.ventas_mostrador (
  id text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  sale_number text NOT NULL,
  document_type text NOT NULL DEFAULT 'venta' CHECK (document_type IN ('venta', 'presupuesto', 'nota_credito')),
  related_sale_id text,
  related_sale_number text,
  restock_returned_items boolean NOT NULL DEFAULT true,
  client_name text NOT NULL DEFAULT 'Consumidor Final',
  client_phone text DEFAULT '',
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  margin_percentage numeric NOT NULL DEFAULT 35,
  discount_percentage numeric NOT NULL DEFAULT 0,
  include_tax boolean NOT NULL DEFAULT false,
  tax_rate numeric NOT NULL DEFAULT 21,
  subtotal numeric NOT NULL DEFAULT 0,
  total numeric NOT NULL DEFAULT 0,
  notes text DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.ventas_mostrador
  ADD COLUMN IF NOT EXISTS document_type text NOT NULL DEFAULT 'venta',
  ADD COLUMN IF NOT EXISTS related_sale_id text,
  ADD COLUMN IF NOT EXISTS related_sale_number text,
  ADD COLUMN IF NOT EXISTS restock_returned_items boolean NOT NULL DEFAULT true;

CREATE INDEX IF NOT EXISTS idx_ventas_mostrador_user_date ON public.ventas_mostrador(user_id, created_at DESC);

ALTER TABLE public.stock_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_movimientos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ventas_mostrador ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "stock_items_user_policy" ON public.stock_items;
CREATE POLICY "stock_items_user_policy" ON public.stock_items
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "stock_movimientos_user_policy" ON public.stock_movimientos;
CREATE POLICY "stock_movimientos_user_policy" ON public.stock_movimientos
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "ventas_mostrador_user_policy" ON public.ventas_mostrador;
CREATE POLICY "ventas_mostrador_user_policy" ON public.ventas_mostrador
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
