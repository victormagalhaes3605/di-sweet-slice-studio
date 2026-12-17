import { products as fallbackProducts, type Product } from './data';

export const DEFAULT_BANNER_IMAGE = '/images/di-hero.png';

interface ProductRow {
  id: string;
  name: string;
  category: string;
  description: string;
  price: number | string;
  image: string;
  badge: string | null;
  flavors: unknown;
  active: boolean;
  sort_order: number;
}

function normalizeFlavors(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
}

function toProduct(row: ProductRow): Product {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    description: row.description ?? '',
    price: Number(row.price),
    image: row.image,
    badge: row.badge ?? '',
    flavors: normalizeFlavors(row.flavors),
    active: row.active,
    sortOrder: row.sort_order,
  };
}

function isMissingTable(error: { code?: string | null; message?: string | null } | null): boolean {
  if (!error) return false;
  const code = error.code ?? '';
  const message = error.message ?? '';
  return (
    code === '42P01' ||
    code === '42703' ||
    code === 'PGRST205' ||
    /does not exist|schema cache/i.test(message)
  );
}

async function loadFallbackProducts(): Promise<Product[]> {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  try {
    const { data } = await supabaseAdmin.from('bakery_availability').select('*');
    const inactive = new Set(
      (data ?? []).filter((row) => row.active === false).map((row) => row.id)
    );
    return fallbackProducts.map((product) => ({
      ...product,
      active: !inactive.has(product.id),
    }));
  } catch {
    return fallbackProducts.map((product) => ({ ...product, active: true }));
  }
}

export async function loadProducts(): Promise<{ products: Product[]; needsMigration: boolean }> {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const { data, error } = await supabaseAdmin
    .from('bakery_products')
    .select('id, name, category, description, price, image, badge, flavors, active, sort_order')
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true });

  if (error) {
    const missing = isMissingTable(error);
    if (!missing) console.error('[catalog] falha ao carregar produtos', error);
    return { products: await loadFallbackProducts(), needsMigration: missing };
  }

  const rows = (data ?? []) as unknown as ProductRow[];
  return { products: rows.map(toProduct), needsMigration: false };
}

export async function loadBannerImage(): Promise<string> {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  try {
    const { data, error } = await supabaseAdmin
      .from('bakery_settings')
      .select('value')
      .eq('key', 'banner_image')
      .maybeSingle();
    if (error || !data?.value) return DEFAULT_BANNER_IMAGE;
    return data.value;
  } catch {
    return DEFAULT_BANNER_IMAGE;
  }
}
