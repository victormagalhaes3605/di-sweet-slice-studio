-- 0002: catálogo de produtos e configurações do site (banner)

CREATE TABLE IF NOT EXISTS public.bakery_products (
  id text PRIMARY KEY,
  name text NOT NULL,
  category text NOT NULL,
  description text NOT NULL DEFAULT '',
  price numeric(10,2) NOT NULL CHECK (price >= 0),
  image text NOT NULL DEFAULT '',
  badge text,
  flavors jsonb NOT NULL DEFAULT '[]'::jsonb,
  active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.bakery_settings (
  key text PRIMARY KEY,
  value text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

REVOKE ALL ON public.bakery_products FROM anon, authenticated;
REVOKE ALL ON public.bakery_settings FROM anon, authenticated;
GRANT ALL ON public.bakery_products TO service_role;
GRANT ALL ON public.bakery_settings TO service_role;

INSERT INTO public.bakery_products (id, name, category, description, price, image, badge, flavors, active, sort_order)
VALUES
  ('brigadeiro', 'Bolo de Brigadeiro', 'Bolos Festivos', 'Massa de chocolate fofinha, recheio cremoso e muito brigadeiro.', 110, '/images/di-brigadeiro.webp', 'O queridinho', '["Chocolate","Chocolate com doce de leite"]'::jsonb, true, 1),
  ('morango', 'Bolo de Ninho com Morango', 'Bolos Festivos', 'A delicadeza do creme de Ninho com morangos fresquinhos.', 120, '/images/di-morango.webp', 'Feito para celebrar', '["Baunilha com Ninho","Baunilha com chantilly"]'::jsonb, true, 2),
  ('limao', 'Torta de Limão', 'Tortas', 'Base crocante, creme de limão e um suspiro de merengue.', 85, '/images/di-limao.webp', 'Na medida certa', '["Tradicional","Limão siciliano"]'::jsonb, true, 3),
  ('cenoura', 'Bolo de Cenoura', 'Bolos Caseiros', 'Sabor de casa, com aquela cobertura generosa de chocolate.', 55, '/images/di-cenoura.webp', 'Sabor de casa', '["Chocolate","Brigadeiro"]'::jsonb, true, 4)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.bakery_settings (key, value)
VALUES ('banner_image', '/images/di-hero.png')
ON CONFLICT (key) DO NOTHING;

INSERT INTO storage.buckets (id, name, public)
VALUES ('site-media', 'site-media', true)
ON CONFLICT (id) DO NOTHING;
