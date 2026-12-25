import { products as fallbackProducts, type GalleryImage, type Product } from './data';

export const DEFAULT_BANNER_IMAGE = '/images/di-hero.png';

const GALLERY_KEY = 'gallery_images';

function normalizeGallery(value: unknown): GalleryImage[] {
  if (typeof value !== 'string' || !value.trim()) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is Record<string, unknown> =>
          typeof item === 'object' && item !== null && typeof item.image === 'string' && item.image.trim().length > 0
      )
      .map((item) => {
        const id = item['id'];
        const caption = item['caption'];
        const category = item['category'];
        const sortOrder = item['sortOrder'];
        return {
          id: typeof id === 'string' && id ? id : crypto.randomUUID(),
          image: String(item['image']),
          caption: typeof caption === 'string' ? caption : '',
          category:
            typeof category === 'string' && category.trim() ? category : 'Inspirações',
          sortOrder:
            typeof sortOrder === 'number' && Number.isFinite(sortOrder) ? sortOrder : 0,
          active: item['active'] !== false,
        };
      })
      .sort((a, b) => a.sortOrder - b.sortOrder);
  } catch {
    return [];
  }
}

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

export async function loadGallery(): Promise<GalleryImage[]> {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  try {
    const { data, error } = await supabaseAdmin
      .from('bakery_settings')
      .select('value')
      .eq('key', GALLERY_KEY)
      .maybeSingle();
    if (error) {
      if (!isMissingTable(error)) console.error('[catalog] falha ao carregar galeria', error);
      return [];
    }
    return normalizeGallery(data?.value);
  } catch {
    return [];
  }
}

export async function saveGallery(images: GalleryImage[]): Promise<GalleryImage[]> {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const sorted = [...images]
    .map((image) => ({ ...image, active: image.active !== false }))
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const { error } = await supabaseAdmin.from('bakery_settings').upsert(
    {
      key: GALLERY_KEY,
      value: JSON.stringify(sorted),
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'key' }
  );
  if (error) {
    console.error('[catalog] falha ao salvar galeria', error);
    throw new Error(
      isMissingTable(error)
        ? 'A configuração do site ainda não existe: rode a migration 0002 no Supabase.'
        : 'Não foi possível salvar a galeria.'
    );
  }
  return sorted;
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
