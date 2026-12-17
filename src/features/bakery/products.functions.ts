import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';

async function requireAdmin(){const {requireAdmin:check}=await import('./admin.server');await check();}

export const getCatalog = createServerFn({ method: 'GET' }).handler(async () => {
  const { loadProducts, loadBannerImage } = await import('./catalog.server');
  const [{ products }, bannerImage] = await Promise.all([loadProducts(), loadBannerImage()]);
  return { products, bannerImage };
});

export const getAdminCatalog = createServerFn({ method: 'GET' }).handler(async () => {
  await requireAdmin();
  const { loadProducts, loadBannerImage } = await import('./catalog.server');
  const [{ products, needsMigration }, bannerImage] = await Promise.all([
    loadProducts(),
    loadBannerImage(),
  ]);
  return { products, bannerImage, needsMigration };
});

const productInput = z.object({
  name: z.string().trim().min(2, 'Informe o nome do produto.').max(100),
  category: z.string().trim().min(2, 'Informe a categoria.').max(50),
  description: z.string().trim().max(500),
  price: z.number().min(0, 'Informe um preço válido.').max(100000),
  image: z.string().trim().min(1, 'Informe a foto do produto.').max(2000),
  badge: z.string().trim().max(40),
  flavors: z
    .array(z.string().trim().min(1).max(80))
    .min(1, 'Informe pelo menos um sabor.')
    .max(20),
  active: z.boolean(),
  sortOrder: z.number().int().min(0).max(9999).optional(),
});

function catalogError(context: string, error: { message?: string; code?: string } | null): Error {
  if (error) console.error(`[catalog] ${context}`, error);
  const missing =
    error?.code === '42P01' ||
    error?.code === 'PGRST205' ||
    /does not exist|schema cache/i.test(error?.message ?? '');
  return new Error(
    missing ? `${context} A tabela ainda não existe: rode a migration 0002 no Supabase.` : context
  );
}

function slugify(value: string): string {
  const base = value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return base || 'produto';
}

export const createProduct = createServerFn({ method: 'POST' })
  .inputValidator(productInput)
  .handler(async ({ data }) => {
    await requireAdmin();
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');

    const base = slugify(data.name);
    let id = base;
    const { data: conflict, error: conflictError } = await supabaseAdmin
      .from('bakery_products')
      .select('id')
      .eq('id', id)
      .maybeSingle();
    if (conflictError) throw catalogError('Não foi possível criar o produto.', conflictError);
    if (conflict) id = `${base.slice(0, 35)}-${crypto.randomUUID().slice(0, 4)}`;

    let sortOrder = data.sortOrder;
    if (sortOrder === undefined) {
      const { data: last } = await supabaseAdmin
        .from('bakery_products')
        .select('sort_order')
        .order('sort_order', { ascending: false })
        .limit(1)
        .maybeSingle();
      sortOrder = (last?.sort_order ?? 0) + 1;
    }

    const { error } = await supabaseAdmin.from('bakery_products').insert({
      id,
      name: data.name,
      category: data.category,
      description: data.description,
      price: data.price,
      image: data.image,
      badge: data.badge || null,
      flavors: data.flavors,
      active: data.active,
      sort_order: sortOrder,
      updated_at: new Date().toISOString(),
    });
    if (error) throw catalogError('Não foi possível criar o produto.', error);
    return { ok: true, id };
  });

export const updateProduct = createServerFn({ method: 'POST' })
  .inputValidator(
    productInput.extend({
      id: z.string().trim().min(1).max(60),
      sortOrder: z.number().int().min(0).max(9999),
    })
  )
  .handler(async ({ data }) => {
    await requireAdmin();
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { error } = await supabaseAdmin
      .from('bakery_products')
      .update({
        name: data.name,
        category: data.category,
        description: data.description,
        price: data.price,
        image: data.image,
        badge: data.badge || null,
        flavors: data.flavors,
        active: data.active,
        sort_order: data.sortOrder,
        updated_at: new Date().toISOString(),
      })
      .eq('id', data.id);
    if (error) throw catalogError('Não foi possível atualizar o produto.', error);
    return { ok: true };
  });

export const deleteProduct = createServerFn({ method: 'POST' })
  .inputValidator(z.object({ id: z.string().trim().min(1).max(60) }))
  .handler(async ({ data }) => {
    await requireAdmin();
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { error } = await supabaseAdmin.from('bakery_products').delete().eq('id', data.id);
    if (error) throw catalogError('Não foi possível apagar o produto.', error);
    return { ok: true };
  });

export const setCatalogProductActive = createServerFn({ method: 'POST' })
  .inputValidator(z.object({ id: z.string().trim().min(1).max(60), active: z.boolean() }))
  .handler(async ({ data }) => {
    await requireAdmin();
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { error } = await supabaseAdmin
      .from('bakery_products')
      .update({ active: data.active, updated_at: new Date().toISOString() })
      .eq('id', data.id);
    if (error) throw catalogError('Não foi possível atualizar o produto.', error);
    return { ok: true };
  });

export const updateBanner = createServerFn({ method: 'POST' })
  .inputValidator(z.object({ imageUrl: z.string().trim().min(1, 'Informe a imagem do banner.').max(2000) }))
  .handler(async ({ data }) => {
    await requireAdmin();
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { error } = await supabaseAdmin.from('bakery_settings').upsert(
      {
        key: 'banner_image',
        value: data.imageUrl,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'key' }
    );
    if (error) throw catalogError('Não foi possível salvar o banner.', error);
    return { ok: true, bannerImage: data.imageUrl };
  });

const IMAGE_DATA_URL = /^data:image\/(png|jpe?g|webp|gif);base64,([A-Za-z0-9+/=]+)$/i;

export const uploadSiteImage = createServerFn({ method: 'POST' })
  .inputValidator(
    z.object({
      dataUrl: z.string().min(20).max(8_000_000),
      folder: z.enum(['banner', 'products']),
    })
  )
  .handler(async ({ data }) => {
    await requireAdmin();
    const match = IMAGE_DATA_URL.exec(data.dataUrl.trim());
    if (!match) throw new Error('Formato de imagem inválido. Use PNG, JPG, WebP ou GIF.');
    const subtype = (match[1] ?? 'png').toLowerCase();
    const base64 = match[2] ?? '';
    const buffer = Buffer.from(base64, 'base64');
    if (buffer.length > 4 * 1024 * 1024) {
      throw new Error('Imagem muito grande. Use uma imagem de até 4 MB.');
    }
    const mime = subtype === 'jpg' ? 'image/jpeg' : `image/${subtype}`;
    const ext = subtype === 'jpeg' ? 'jpg' : subtype;

    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const bucket = 'site-media';
    const { error: bucketError } = await supabaseAdmin.storage.createBucket(bucket, { public: true });
    if (bucketError && !/already exists|duplicate/i.test(bucketError.message)) {
      const { error: getBucketError } = await supabaseAdmin.storage.getBucket(bucket);
      if (getBucketError) {
        throw new Error(`Não foi possível preparar o armazenamento de imagens (${bucketError.message}).`);
      }
    }

    const path = `${data.folder}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
    const { error: uploadError } = await supabaseAdmin.storage
      .from(bucket)
      .upload(path, buffer, { contentType: mime, upsert: false });
    if (uploadError) throw new Error(`Não foi possível enviar a imagem: ${uploadError.message}`);

    const { data: publicData } = supabaseAdmin.storage.from(bucket).getPublicUrl(path);
    return { url: publicData.publicUrl };
  });
