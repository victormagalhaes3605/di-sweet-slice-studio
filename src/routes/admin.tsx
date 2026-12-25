import { createFileRoute } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { useRef, useState } from 'react';
import { queryOptions, useSuspenseQuery, useQueryClient, useQuery } from '@tanstack/react-query';
import { LockKeyhole, LogOut, CalendarDays } from 'lucide-react';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover';
import { ptBR } from 'date-fns/locale';
import {
  adminSession,
  unlockAdmin,
  lockAdmin,
  getAdminOrders,
  getAvailability,
  updateOrderStatus,
  createAdminOrder,
  updateAdminOrder,
  deleteAdminOrder,
  blockDate,
} from '@/features/bakery/orders.functions';
import {
  createProduct,
  updateProduct,
  deleteProduct,
  setCatalogProductActive,
  updateBanner,
  uploadSiteImage,
  addGalleryImages,
  updateGalleryImage,
  deleteGalleryImage,
} from '@/features/bakery/products.functions';
import { adminCatalogQuery } from '@/features/bakery/queries';
import {
  products as fallbackProducts,
  statuses,
  money,
  dayKey,
  sizes,
  itemPrice,
  deliveryFee,
  type Product,
  type GalleryImage,
} from '@/features/bakery/data';
import { pageHead } from '@/features/bakery/meta';

const sessionQuery = queryOptions({
  queryKey: ['admin-session'],
  queryFn: () => adminSession(),
  staleTime: 0,
});

export const Route = createFileRoute('/admin')({
  head: () =>
    pageHead(
      'Painel da confeitaria',
      'Área protegida para acompanhar encomendas e gerenciar a agenda de produção da confeitaria.'
    ),
  loader: ({ context }) => context.queryClient.ensureQueryData(sessionQuery),
  component: Admin,
  errorComponent: ({ error, reset }) => (
    <main className="content-width page-content">
      <span className="eyebrow">ÁREA DA CONFEITARIA</span>
      <h1>Não foi possível carregar o painel</h1>
      <p className="form-error" role="alert">
        {error instanceof Error ? error.message : 'Erro inesperado.'}
      </p>
      <Button onClick={() => reset()}>Tentar novamente</Button>
    </main>
  ),
});

function Admin() {
  const { data } = useSuspenseQuery(sessionQuery);
  const queryClient = useQueryClient();
  const unlock = useServerFn(unlockAdmin);
  const lock = useServerFn(lockAdmin);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (!data.unlocked) {
    return (
      <main className="admin-login">
        <LockKeyhole size={32} />
        <span className="eyebrow">BOLOS E TORTAS DA DI</span>
        <h1>Seu cantinho de gestão</h1>
        <p>Acesse a agenda de encomendas da confeitaria.</p>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError('');
            try {
              const result = await unlock({ data: { password } });
              if (result.ok) {
                setPassword('');
                await queryClient.invalidateQueries({ queryKey: ['admin-session'] });
              } else {
                setError('Senha incorreta. Tente novamente.');
              }
            } catch {
              setError('Não foi possível acessar o painel.');
            } finally {
              setBusy(false);
            }
          }}
          className="form-stack"
        >
          <label>
            Senha
            <Input
              type="password"
              required
              maxLength={200}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          {error && (
            <p role="alert" className="form-error">
              {error}
            </p>
          )}
          <Button type="submit" disabled={busy}>
            {busy ? 'Entrando…' : 'Acessar painel'}
          </Button>
        </form>
      </main>
    );
  }

  return (
    <main className="content-width page-content">
      <div className="section-title-row">
        <div>
          <span className="eyebrow">ÁREA DA CONFEITARIA</span>
          <h1>Agenda de encomendas</h1>
        </div>
        <Button
          variant="outline"
          onClick={async () => {
            await lock();
            queryClient.removeQueries({ queryKey: ['admin-orders'] });
            await queryClient.invalidateQueries({ queryKey: ['admin-session'] });
          }}
        >
          <LogOut />
          Sair
        </Button>
      </div>
      <AdminPanel />
    </main>
  );
}

const ordersQuery = queryOptions({
  queryKey: ['admin-orders'],
  queryFn: () => getAdminOrders(),
  refetchInterval: 10000,
});

const availQuery = queryOptions({
  queryKey: ['availability'],
  queryFn: () => getAvailability(),
});

const customerSchema = z.object({
  name: z.string(),
  phone: z.string(),
  cpf: z.string(),
  address: z.string(),
  zip: z.string().optional(),
});

const detailSchema = z.array(
  z.object({
    name: z.string(),
    size: z.string(),
    flavor: z.string(),
    message: z.string(),
    notes: z.string(),
    quantity: z.number(),
    price: z.number(),
  })
);

type AdminOrder = Awaited<ReturnType<typeof getAdminOrders>>[number];
type AdminItem = {
  productId: string;
  size: 'P' | 'M' | 'G';
  flavor: string;
  message: string;
  notes: string;
  quantity: number;
};
const SLOTS = ['10h às 13h', '14h às 17h'] as const;
const FULFILLMENTS = ['Retirada', 'Entrega'] as const;
const PAYMENTS = ['Pix', 'Cartão'] as const;
type OrderDraft = {
  name: string;
  phone: string;
  cpf: string;
  address: string;
  zip: string;
  date: string;
  slot: (typeof SLOTS)[number];
  fulfillment: (typeof FULFILLMENTS)[number];
  payment: (typeof PAYMENTS)[number];
  status: (typeof statuses)[number];
  items: AdminItem[];
  demo: boolean;
};

function defaultItem(catalog: Product[]): AdminItem {
  const product = catalog[0];
  return {
    productId: product?.id ?? 'brigadeiro',
    size: 'P',
    flavor: product?.flavors[0] ?? '',
    message: '',
    notes: '',
    quantity: 1,
  };
}

function emptyOrder(catalog: Product[]): OrderDraft {
  return {
    name: '',
    phone: '',
    cpf: '',
    address: '',
    zip: '',
    date: dayKey(new Date(Date.now() + 3 * 24 * 60 * 60 * 1000)),
    slot: '10h às 13h',
    fulfillment: 'Retirada',
    payment: 'Pix',
    status: 'Aguardando Pagamento',
    items: [defaultItem(catalog)],
    demo: false,
  };
}

const rawItemSchema = z.array(
  z.object({
    productId: z.string(),
    size: z.enum(['P', 'M', 'G']),
    flavor: z.string(),
    message: z.string().optional(),
    notes: z.string().optional(),
    quantity: z.number(),
  })
);

function orderToDraft(order: AdminOrder, catalog: Product[]): OrderDraft {
  const customer = customerSchema.safeParse(order.customer);
  const items = rawItemSchema.safeParse(order.items);
  return {
    name: customer.success ? customer.data.name : '',
    phone: customer.success ? customer.data.phone : '',
    cpf: customer.success ? customer.data.cpf : '',
    address: customer.success ? customer.data.address : '',
    zip: customer.success ? customer.data.zip ?? '' : '',
    date: order.desired_date,
    slot: order.time_slot === '14h às 17h' ? '14h às 17h' : '10h às 13h',
    fulfillment: order.fulfillment === 'Entrega' ? 'Entrega' : 'Retirada',
    payment: order.payment_method === 'Cartão' ? 'Cartão' : 'Pix',
    status: (statuses as readonly string[]).includes(order.status)
      ? (order.status as OrderDraft['status'])
      : 'Aguardando Pagamento',
    items:
      items.success && items.data.length
        ? items.data.map((item) => ({
            productId: item.productId,
            size: item.size,
            flavor: item.flavor,
            message: item.message ?? '',
            notes: item.notes ?? '',
            quantity: item.quantity,
          }))
        : [defaultItem(catalog)],
    demo: order.demo,
  };
}

function OrderEditor({
  initial,
  catalog,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial: OrderDraft;
  catalog: Product[];
  submitLabel: string;
  onSubmit: (draft: OrderDraft) => Promise<void>;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState<OrderDraft>(initial);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  function set<K extends keyof OrderDraft>(key: K, value: OrderDraft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function setItem(index: number, patch: Partial<AdminItem>) {
    setDraft((current) => ({
      ...current,
      items: current.items.map((item, i) => (i === index ? { ...item, ...patch } : item)),
    }));
  }

  function addItem() {
    setDraft((current) => ({ ...current, items: [...current.items, defaultItem(catalog)] }));
  }

  function removeItem(index: number) {
    setDraft((current) => ({ ...current, items: current.items.filter((_, i) => i !== index) }));
  }

  const preview =
    draft.items.reduce((sum, item) => sum + itemPrice(item, catalog) * item.quantity, 0) +
    deliveryFee(draft.fulfillment);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    if (!draft.items.length) {
      setError('Adicione pelo menos um item.');
      return;
    }
    if (!draft.date) {
      setError('Informe a data desejada.');
      return;
    }
    setBusy(true);
    try {
      await onSubmit(draft);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível salvar.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="form-stack order-editor" onSubmit={submit}>
      <div className="form-two">
        <label>
          Nome do cliente
          <Input value={draft.name} onChange={(e) => set('name', e.target.value)} required maxLength={100} />
        </label>
        <label>
          WhatsApp
          <Input value={draft.phone} onChange={(e) => set('phone', e.target.value)} maxLength={20} />
        </label>
        <label>
          CPF
          <Input value={draft.cpf} onChange={(e) => set('cpf', e.target.value)} maxLength={14} />
        </label>
        <label>
          CEP
          <Input value={draft.zip} onChange={(e) => set('zip', e.target.value)} maxLength={9} />
        </label>
      </div>

      <label>
        Endereço (para entrega)
        <Input value={draft.address} onChange={(e) => set('address', e.target.value)} maxLength={250} />
      </label>

      <div className="form-two">
        <label>
          Data desejada
          <Input type="date" value={draft.date} onChange={(e) => set('date', e.target.value)} required />
        </label>
        <label>
          Horário
          <select value={draft.slot} onChange={(e) => set('slot', e.target.value as OrderDraft['slot'])}>
            {SLOTS.map((slot) => (
              <option key={slot}>{slot}</option>
            ))}
          </select>
        </label>
        <label>
          Modalidade
          <select
            value={draft.fulfillment}
            onChange={(e) => set('fulfillment', e.target.value as OrderDraft['fulfillment'])}
          >
            {FULFILLMENTS.map((mode) => (
              <option key={mode}>{mode}</option>
            ))}
          </select>
        </label>
        <label>
          Pagamento
          <select value={draft.payment} onChange={(e) => set('payment', e.target.value as OrderDraft['payment'])}>
            {PAYMENTS.map((method) => (
              <option key={method}>{method}</option>
            ))}
          </select>
        </label>
        <label>
          Status
          <select value={draft.status} onChange={(e) => set('status', e.target.value as OrderDraft['status'])}>
            {statuses.map((status) => (
              <option key={status}>{status}</option>
            ))}
          </select>
        </label>
      </div>

      <label className="checkbox">
        <input type="checkbox" checked={draft.demo} onChange={(e) => set('demo', e.target.checked)} />
        Pedido de teste (sem cobrança online)
      </label>

      <div>
        <strong style={{ fontSize: 13 }}>Itens</strong>
        {draft.items.map((item, index) => {
          const product = catalog.find((candidate) => candidate.id === item.productId);
          return (
            <div className="order-item" key={index} style={{ marginTop: 12 }}>
              <div className="order-item-head">
                <strong>Item {index + 1}</strong>
                <Button type="button" variant="link" onClick={() => removeItem(index)}>
                  Remover
                </Button>
              </div>
              <div className="form-two">
                <label>
                  Produto
                  <select
                    value={item.productId}
                    onChange={(e) => {
                      const chosen = catalog.find((candidate) => candidate.id === e.target.value);
                      setItem(index, {
                        productId: e.target.value,
                        flavor: chosen?.flavors[0] ?? item.flavor,
                      });
                    }}
                  >
                    {catalog.map((candidate) => (
                      <option key={candidate.id} value={candidate.id}>
                        {candidate.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Tamanho
                  <select
                    value={item.size}
                    onChange={(e) => setItem(index, { size: e.target.value as AdminItem['size'] })}
                  >
                    {sizes.map((size) => (
                      <option key={size.id} value={size.id}>
                        {size.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Sabor
                  <select value={item.flavor} onChange={(e) => setItem(index, { flavor: e.target.value })}>
                    {(product?.flavors ?? []).map((flavor) => (
                      <option key={flavor}>{flavor}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Quantidade
                  <Input
                    type="number"
                    min={1}
                    max={20}
                    value={item.quantity}
                    onChange={(e) =>
                      setItem(index, {
                        quantity: Math.max(1, Math.min(20, Number(e.target.value) || 1)),
                      })
                    }
                  />
                </label>
              </div>
              <div className="form-two">
                <label>
                  Mensagem
                  <Input
                    value={item.message}
                    onChange={(e) => setItem(index, { message: e.target.value })}
                    maxLength={120}
                  />
                </label>
                <label>
                  Observações
                  <Input
                    value={item.notes}
                    onChange={(e) => setItem(index, { notes: e.target.value })}
                    maxLength={500}
                  />
                </label>
              </div>
            </div>
          );
        })}
        <Button type="button" variant="outline" size="sm" onClick={addItem} style={{ marginTop: 12 }}>
          Adicionar item
        </Button>
      </div>

      <p className="demo-notice" style={{ marginTop: 0 }}>
        Total recalculado no servidor: <strong>{money(preview)}</strong>
      </p>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      <div className="admin-order-actions">
        <Button type="submit" disabled={busy}>
          {busy ? 'Salvando…' : submitLabel}
        </Button>
        <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}

function AdminPanel() {
  const { data: orders } = useSuspenseQuery(ordersQuery);
  const { data: availability } = useSuspenseQuery(availQuery);
  const client = useQueryClient();
  const { data: adminCatalog, refetch: refetchCatalog } = useQuery(adminCatalogQuery);
  const catalogProducts: Product[] = adminCatalog?.products ?? fallbackProducts;
  const bannerImage = adminCatalog?.bannerImage ?? '/images/di-hero.png';
  const gallery: GalleryImage[] = adminCatalog?.gallery ?? [];
  const needsCatalogMigration = adminCatalog?.needsMigration ?? false;
  const change = useServerFn(updateOrderStatus);
  const toggle = useServerFn(setCatalogProductActive);
  const block = useServerFn(blockDate);
  const create = useServerFn(createAdminOrder);
  const update = useServerFn(updateAdminOrder);
  const remove = useServerFn(deleteAdminOrder);
  const [view, setView] = useState<'orders' | 'products' | 'gallery' | 'banner'>('orders');
  const [filter, setFilter] = useState('Todos');
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function action(fn: () => Promise<unknown>) {
    setBusy(true);
    setError('');
    try {
      await fn();
      await Promise.all([
        client.invalidateQueries({ queryKey: ['admin-orders'] }),
        client.invalidateQueries({ queryKey: ['availability'] }),
        client.invalidateQueries({ queryKey: ['admin-catalog'] }),
        client.invalidateQueries({ queryKey: ['catalog'] }),
      ]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível atualizar.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="admin-stats">
        <div>
          <span>Encomendas</span>
          <strong>{orders.length}</strong>
        </div>
        <div>
          <span>Em produção</span>
          <strong>{orders.filter((o) => o.status === statuses[1]).length}</strong>
        </div>
        <div>
          <span>Aguardando pagamento</span>
          <strong>{orders.filter((o) => o.status === statuses[0]).length}</strong>
        </div>
      </div>

      <div className="category-tabs" style={{ marginBottom: 20 }}>
        {(
          [
            ['orders', 'Encomendas'],
            ['products', 'Produtos'],
            ['gallery', 'Galeria'],
            ['banner', 'Banner'],
          ] as const
        ).map(([key, label]) => (
          <Button
            key={key}
            size="sm"
            variant={view === key ? 'default' : 'ghost'}
            onClick={() => setView(key)}
          >
            {label}
          </Button>
        ))}
      </div>

      {needsCatalogMigration && (
        <p className="demo-notice" role="alert" style={{ marginBottom: 16 }}>
          Os produtos, a galeria e o banner ainda estão a usar os valores padrão. Rode a migration
          0002 no Supabase para ativar o CRUD e o banner personalizado.
        </p>
      )}

      <div className="admin-layout" style={view === 'orders' ? undefined : { display: 'none' }}>
        <section>
          <div className="section-title-row" style={{ marginBottom: 16 }}>
            <h2 style={{ fontSize: 22 }}>Encomendas</h2>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setCreating((value) => !value);
                setEditing(null);
              }}
            >
              {creating ? 'Fechar' : 'Nova encomenda'}
            </Button>
          </div>

          {creating && (
            <OrderEditor
              initial={emptyOrder(catalogProducts)}
              catalog={catalogProducts}
              submitLabel="Criar encomenda"
              onSubmit={async (draft) => {
                await create({ data: draft });
                await client.invalidateQueries({ queryKey: ['admin-orders'] });
                setCreating(false);
              }}
              onCancel={() => setCreating(false)}
            />
          )}

          <div className="category-tabs">
            {['Todos', ...statuses].map((s) => (
              <Button
                size="sm"
                variant={s === filter ? 'default' : 'ghost'}
                onClick={() => setFilter(s)}
                key={s}
              >
                {s}
              </Button>
            ))}
          </div>

          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}

          {orders
            .filter((o) => filter === 'Todos' || o.status === filter)
            .map((o) => {
              const customer = customerSchema.safeParse(o.customer);
              const items = detailSchema.safeParse(o.items);
              return (
                <article className="admin-order" key={o.id}>
                  <div className="section-title-row">
                    <div>
                      <small>
                        {o.code} {o.demo ? '· Teste' : ''}
                      </small>
                      <h3>{customer.success ? customer.data.name : 'Cliente'}</h3>
                      <p>
                        {o.desired_date.split('-').reverse().join('/')} · {o.time_slot} ·{' '}
                        {o.fulfillment}
                      </p>
                    </div>
                    <strong>{money(o.total)}</strong>
                  </div>

                  <div className="admin-order-bottom">
                    <span className="status-badge">{o.status}</span>
                    <div className="admin-order-actions">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setEditing(editing === o.id ? null : o.id)}
                      >
                        {editing === o.id ? 'Fechar edição' : 'Editar'}
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={busy}
                        onClick={() => {
                          if (
                            window.confirm(
                              `Apagar a encomenda ${o.code}? Esta ação não pode ser desfeita.`
                            )
                          ) {
                            action(() => remove({ data: { id: o.id } }));
                          }
                        }}
                      >
                        Apagar
                      </Button>
                      <Button
                        variant="link"
                        onClick={() => setSelected(selected === o.id ? null : o.id)}
                      >
                        {selected === o.id ? 'Fechar detalhes' : 'Ver detalhes'}
                      </Button>
                    </div>
                  </div>

                  {editing === o.id && (
                    <OrderEditor
                      key={o.id}
                      initial={orderToDraft(o, catalogProducts)}
                      catalog={catalogProducts}
                      submitLabel="Salvar alterações"
                      onSubmit={async (draft) => {
                        await update({ data: { id: o.id, ...draft } });
                        await client.invalidateQueries({ queryKey: ['admin-orders'] });
                        setEditing(null);
                      }}
                      onCancel={() => setEditing(null)}
                    />
                  )}

                  {selected === o.id && (
                    <div className="order-expanded">
                      {customer.success && (
                        <>
                          <p>WhatsApp: {customer.data.phone}</p>
                          <p>CPF: {customer.data.cpf}</p>
                          {o.fulfillment === 'Entrega' && (
                            <p>
                              Endereço: {customer.data.address} · CEP {customer.data.zip}
                            </p>
                          )}
                        </>
                      )}

                      {items.success &&
                        items.data.map((i, n) => (
                          <div key={n}>
                            <strong>
                              {i.quantity} × {i.name} · {i.size}
                            </strong>
                            <p>{i.flavor}</p>
                            <p>Mensagem: {i.message || 'Sem mensagem'}</p>
                            <p>Observações: {i.notes || 'Nenhuma'}</p>
                          </div>
                        ))}

                      <p>
                        Pagamento: {o.payment_method} {o.demo ? '(demonstrativo)' : ''}
                      </p>

                      {o.asaas_payment_id && <p>Cobrança Asaas: {o.asaas_payment_id}</p>}
                      {o.asaas_invoice_url && (
                        <p>
                          Fatura:{' '}
                          <a
                            href={o.asaas_invoice_url}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            Abrir link Asaas
                          </a>
                        </p>
                      )}
                      {o.paid_at && (
                        <p>Pago em: {new Date(o.paid_at).toLocaleString('pt-BR')}</p>
                      )}

                      <label>
                        Status
                        <select
                          disabled={busy}
                          value={o.status}
                          onChange={(e) =>
                            action(() =>
                              change({
                                data: {
                                  id: o.id,
                                  status: e.target.value as (typeof statuses)[number],
                                },
                              })
                            )
                          }
                        >
                          {statuses.map((s) => (
                            <option key={s}>{s}</option>
                          ))}
                        </select>
                      </label>
                    </div>
                  )}
                </article>
              );
            })}

          {!orders.filter((o) => filter === 'Todos' || o.status === filter).length && (
            <p className="empty-state">Nenhuma encomenda neste status.</p>
          )}
        </section>

        <aside className="admin-sidebar">
          <h2>Disponibilidade do cardápio</h2>
          {catalogProducts.map((p) => (
            <div className="product-switch" key={p.id}>
              <img src={p.image} alt="" />
              <span>{p.name}</span>
              <Switch
                aria-label={`Ativar ${p.name}`}
                disabled={busy || needsCatalogMigration}
                checked={p.active !== false}
                onCheckedChange={(active) =>
                  action(() => toggle({ data: { id: p.id, active } }))
                }
              />
            </div>
          ))}

          <h2 className="mt-8">Agenda de produção</h2>
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline">
                <CalendarDays />
                Bloquear uma data
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0">
              <Calendar
                mode="single"
                locale={ptBR}
                className="pointer-events-auto"
                onSelect={(d) => {
                  if (d) action(() => block({ data: { date: dayKey(d), blocked: true } }));
                }}
              />
            </PopoverContent>
          </Popover>

          {availability.dates.map((d) => (
            <div className="blocked-date" key={d}>
              <span>{d.split('-').reverse().join('/')}</span>
              <Button
                variant="link"
                disabled={busy}
                onClick={() => action(() => block({ data: { date: d, blocked: false } }))}
              >
                Liberar
              </Button>
            </div>
          ))}
        </aside>
      </div>

      {view === 'products' && (
        <ProductsManager
          products={catalogProducts}
          needsMigration={needsCatalogMigration}
          onChanged={async () => {
            await refetchCatalog();
            await client.invalidateQueries({ queryKey: ['catalog'] });
          }}
        />
      )}

      {view === 'gallery' && (
        <GalleryManager
          gallery={gallery}
          needsMigration={needsCatalogMigration}
          onChanged={async () => {
            await refetchCatalog();
            await client.invalidateQueries({ queryKey: ['catalog'] });
          }}
        />
      )}

      {view === 'banner' && (
        <BannerManager
          bannerImage={bannerImage}
          needsMigration={needsCatalogMigration}
          onChanged={async () => {
            await refetchCatalog();
            await client.invalidateQueries({ queryKey: ['catalog'] });
          }}
        />
      )}
    </>
  );
}

async function imageFileToDataUrl(file: File, maxWidth: number): Promise<string> {
  if (file.type === 'image/svg+xml') throw new Error('Use PNG, JPG, WebP ou GIF.');
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
    reader.readAsDataURL(file);
  });
  if (file.type === 'image/gif') return dataUrl;
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Imagem inválida.'));
    img.src = dataUrl;
  });
  if (image.width <= maxWidth) return dataUrl;
  const scale = maxWidth / image.width;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const context = canvas.getContext('2d');
  if (!context) return dataUrl;
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.85);
}

type ProductDraft = {
  name: string;
  category: string;
  description: string;
  price: string;
  image: string;
  badge: string;
  flavorsText: string;
  active: boolean;
  sortOrder: string;
};

function productToDraft(product: Product, index: number): ProductDraft {
  return {
    name: product.name,
    category: product.category,
    description: product.description,
    price: String(product.price),
    image: product.image,
    badge: product.badge,
    flavorsText: product.flavors.join('\n'),
    active: product.active !== false,
    sortOrder: String(product.sortOrder ?? index + 1),
  };
}

function emptyProductDraft(products: Product[]): ProductDraft {
  const maxOrder = products.reduce((max, p) => Math.max(max, p.sortOrder ?? 0), 0);
  return {
    name: '',
    category: products[0]?.category ?? 'Bolos Festivos',
    description: '',
    price: '',
    image: '',
    badge: '',
    flavorsText: '',
    active: true,
    sortOrder: String(maxOrder + 1),
  };
}

function productDraftToInput(draft: ProductDraft) {
  return {
    name: draft.name.trim(),
    category: draft.category.trim(),
    description: draft.description.trim(),
    price: Number(draft.price.replace(',', '.')),
    image: draft.image.trim(),
    badge: draft.badge.trim(),
    flavors: draft.flavorsText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean),
    active: draft.active,
    sortOrder: Math.max(0, Math.floor(Number(draft.sortOrder) || 0)),
  };
}

function ProductEditor({
  initial,
  categoryOptions,
  submitLabel,
  onSubmit,
  onCancel,
  onUpload,
}: {
  initial: ProductDraft;
  categoryOptions: string[];
  submitLabel: string;
  onSubmit: (draft: ProductDraft) => Promise<void>;
  onCancel: () => void;
  onUpload: (file: File) => Promise<string>;
}) {
  const [draft, setDraft] = useState<ProductDraft>(initial);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  function set<K extends keyof ProductDraft>(key: K, value: ProductDraft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  async function pickFile(file: File | undefined) {
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const url = await onUpload(file);
      set('image', url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível enviar a imagem.');
    } finally {
      setUploading(false);
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    if (!draft.name.trim()) {
      setError('Informe o nome do produto.');
      return;
    }
    if (!draft.price.trim() || !Number.isFinite(Number(draft.price.replace(',', '.')))) {
      setError('Informe um preço válido.');
      return;
    }
    if (!draft.image.trim()) {
      setError('Informe ou envie a foto do produto.');
      return;
    }
    if (!draft.flavorsText.trim()) {
      setError('Informe pelo menos um sabor.');
      return;
    }
    setBusy(true);
    try {
      await onSubmit(draft);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível salvar o produto.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="form-stack order-editor product-editor" onSubmit={submit}>
      <div className="form-two">
        <label>
          Nome do produto
          <Input value={draft.name} onChange={(e) => set('name', e.target.value)} required maxLength={100} />
        </label>
        <label>
          Categoria
          <Input
            list="product-category-options"
            value={draft.category}
            onChange={(e) => set('category', e.target.value)}
            required
            maxLength={50}
          />
        </label>
        <label>
          Preço (R$)
          <Input
            type="number"
            min={0}
            step="0.01"
            value={draft.price}
            onChange={(e) => set('price', e.target.value)}
            required
          />
        </label>
        <label>
          Ordem
          <Input
            type="number"
            min={0}
            max={9999}
            value={draft.sortOrder}
            onChange={(e) => set('sortOrder', e.target.value)}
          />
        </label>
      </div>

      <datalist id="product-category-options">
        {categoryOptions.map((category) => (
          <option key={category} value={category} />
        ))}
      </datalist>

      <label>
        Descrição
        <Textarea
          value={draft.description}
          onChange={(e) => set('description', e.target.value)}
          maxLength={500}
          rows={3}
        />
      </label>

      <label>
        Foto do produto (URL)
        <Input
          value={draft.image}
          onChange={(e) => set('image', e.target.value)}
          maxLength={2000}
          placeholder="/images/... ou https://..."
        />
      </label>

      <div className="image-upload-row">
        <input
          ref={fileInput}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          hidden
          onChange={(e) => {
            void pickFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        <Button
          type="button"
          variant="outline"
          disabled={uploading || busy}
          onClick={() => fileInput.current?.click()}
        >
          {uploading ? 'Enviando foto…' : 'Escolher foto do computador'}
        </Button>
        <small>JPG, PNG, WebP ou GIF — até 4 MB</small>
      </div>

      {draft.image && (
        <img className="dialog-product-img" src={draft.image} alt="Pré-visualização do produto" />
      )}

      <div className="form-two">
        <label>
          Selo / badge
          <Input value={draft.badge} onChange={(e) => set('badge', e.target.value)} maxLength={40} />
        </label>
        <label>
          Sabores (um por linha)
          <Textarea
            value={draft.flavorsText}
            onChange={(e) => set('flavorsText', e.target.value)}
            rows={3}
            placeholder={'Chocolate\nChocolate com doce de leite'}
          />
        </label>
      </div>

      <label className="checkbox">
        <input
          type="checkbox"
          checked={draft.active}
          onChange={(e) => set('active', e.target.checked)}
        />
        Produto ativo (visível no site)
      </label>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      <div className="admin-order-actions">
        <Button type="submit" disabled={busy || uploading}>
          {busy ? 'Salvando…' : submitLabel}
        </Button>
        <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}

function ProductsManager({
  products,
  needsMigration,
  onChanged,
}: {
  products: Product[];
  needsMigration: boolean;
  onChanged: () => Promise<void>;
}) {
  const create = useServerFn(createProduct);
  const update = useServerFn(updateProduct);
  const remove = useServerFn(deleteProduct);
  const upload = useServerFn(uploadSiteImage);
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function uploadFile(file: File) {
    const dataUrl = await imageFileToDataUrl(file, 1200);
    const result = await upload({ data: { dataUrl, folder: 'products' } });
    return result.url;
  }

  const categoryOptions = Array.from(new Set(products.map((p) => p.category).filter(Boolean)));
  const editingProduct =
    editing && editing !== 'new' ? products.find((p) => p.id === editing) ?? null : null;

  return (
    <section>
      <div className="section-title-row" style={{ marginBottom: 16 }}>
        <div>
          <span className="eyebrow">CATÁLOGO DO SITE</span>
          <h2 style={{ fontSize: 24 }}>Produtos</h2>
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={needsMigration || busy}
          onClick={() => setEditing(editing === 'new' ? null : 'new')}
        >
          {editing === 'new' ? 'Fechar' : 'Novo produto'}
        </Button>
      </div>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      {editing === 'new' && (
        <ProductEditor
          initial={emptyProductDraft(products)}
          categoryOptions={categoryOptions}
          submitLabel="Criar produto"
          onUpload={uploadFile}
          onSubmit={async (draft) => {
            await create({ data: productDraftToInput(draft) });
            await onChanged();
            setEditing(null);
          }}
          onCancel={() => setEditing(null)}
        />
      )}

      {editingProduct && (
        <ProductEditor
          key={editingProduct.id}
          initial={productToDraft(editingProduct, products.indexOf(editingProduct))}
          categoryOptions={categoryOptions}
          submitLabel="Salvar produto"
          onUpload={uploadFile}
          onSubmit={async (draft) => {
            await update({ data: { id: editingProduct.id, ...productDraftToInput(draft) } });
            await onChanged();
            setEditing(null);
          }}
          onCancel={() => setEditing(null)}
        />
      )}

      <div className="admin-products-list">
        {products.map((product) => (
          <article className="admin-order admin-product-row" key={product.id}>
            <div className="admin-product-info">
              <img src={product.image} alt={product.name} />
              <div>
                <small>
                  {product.category} · {product.id}
                </small>
                <h3>{product.name}</h3>
                <p>
                  {money(product.price)} · {product.active === false ? 'Pausado' : 'Ativo'}
                </p>
              </div>
            </div>
            <div className="admin-order-actions">
              <Button
                variant="outline"
                size="sm"
                disabled={busy || needsMigration}
                onClick={() => setEditing(editing === product.id ? null : product.id)}
              >
                {editing === product.id ? 'Fechar' : 'Editar'}
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={busy || needsMigration}
                onClick={async () => {
                  if (
                    !window.confirm(
                      `Apagar o produto ${product.name}? Encomendas antigas não serão alteradas.`
                    )
                  ) {
                    return;
                  }
                  setBusy(true);
                  setError('');
                  try {
                    await remove({ data: { id: product.id } });
                    await onChanged();
                    if (editing === product.id) setEditing(null);
                  } catch (e) {
                    setError(e instanceof Error ? e.message : 'Não foi possível apagar o produto.');
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Apagar
              </Button>
            </div>
          </article>
        ))}
        {!products.length && (
          <p className="empty-state">Nenhum produto cadastrado. Crie o primeiro.</p>
        )}
      </div>
    </section>
  );
}

function BannerManager({
  bannerImage,
  needsMigration,
  onChanged,
}: {
  bannerImage: string;
  needsMigration: boolean;
  onChanged: () => Promise<void>;
}) {
  const save = useServerFn(updateBanner);
  const upload = useServerFn(uploadSiteImage);
  const [image, setImage] = useState(bannerImage);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  async function persist(imageUrl: string) {
    setBusy(true);
    try {
      await save({ data: { imageUrl } });
      setImage(imageUrl);
      await onChanged();
      setNotice('Banner atualizado! Já está visível na página inicial.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível salvar o banner.');
    } finally {
      setBusy(false);
    }
  }

  async function pickFile(file: File | undefined) {
    if (!file) return;
    setUploading(true);
    setError('');
    setNotice('');
    try {
      const dataUrl = await imageFileToDataUrl(file, 1920);
      const result = await upload({ data: { dataUrl, folder: 'banner' } });
      await persist(result.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível enviar a imagem.');
    } finally {
      setUploading(false);
    }
  }

  return (
    <section>
      <div className="section-title-row" style={{ marginBottom: 16 }}>
        <div>
          <span className="eyebrow">PÁGINA INICIAL</span>
          <h2 style={{ fontSize: 24 }}>Foto do banner</h2>
        </div>
      </div>

      {needsMigration && (
        <p className="demo-notice" role="alert">
          Rode a migration 0002 no Supabase para conseguir salvar o banner.
        </p>
      )}

      <div className="banner-preview">
        <img src={image || '/images/di-hero.png'} alt="Pré-visualização do banner" />
      </div>

      <div className="form-stack">
        <input
          ref={fileInput}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          hidden
          onChange={(e) => {
            void pickFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        <div className="image-upload-row">
          <Button
            type="button"
            disabled={busy || uploading || needsMigration}
            onClick={() => fileInput.current?.click()}
          >
            {uploading ? 'Enviando e salvando…' : busy ? 'Salvando…' : 'Escolher foto do computador'}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={busy || uploading || needsMigration}
            onClick={() => {
              setError('');
              setNotice('');
              void persist('/images/di-hero.png');
            }}
          >
            Usar imagem padrão
          </Button>
          <small>JPG, PNG, WebP ou GIF — até 4 MB</small>
        </div>

        {notice && (
          <p className="demo-notice" role="status" style={{ marginTop: 0 }}>
            {notice}
          </p>
        )}

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
      </div>
    </section>
  );
}

const GALLERY_CATEGORIES = [
  'Temáticos',
  'Florais',
  'Frutas & Sobremesas',
  'Salgados',
  'Mesas de Festa',
  'Inspirações',
];

function captionFromFilename(name: string) {
  const base = name.replace(/\.[^.]+$/, '');
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(base)) return '';
  return base.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160);
}

function GalleryManager({
  gallery,
  needsMigration,
  onChanged,
}: {
  gallery: GalleryImage[];
  needsMigration: boolean;
  onChanged: () => Promise<void>;
}) {
  const addBatch = useServerFn(addGalleryImages);
  const update = useServerFn(updateGalleryImage);
  const remove = useServerFn(deleteGalleryImage);
  const upload = useServerFn(uploadSiteImage);
  const fileInput = useRef<HTMLInputElement>(null);
  const [category, setCategory] = useState('Temáticos');
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<GalleryImage | null>(null);
  const categoryOptions = Array.from(new Set([...GALLERY_CATEGORIES, ...gallery.map((i) => i.category)]));

  async function pickFiles(files: FileList | null) {
    const list = Array.from(files ?? []);
    if (!list.length) return;
    setBusy(true);
    setError('');
    setNotice('');
    const images: { image: string; caption: string; category: string }[] = [];
    const failed: string[] = [];
    for (let index = 0; index < list.length; index++) {
      const file = list[index];
      if (!file) continue;
      setProgress(`Enviando foto ${index + 1} de ${list.length}…`);
      try {
        const dataUrl = await imageFileToDataUrl(file, 1400);
        const result = await upload({ data: { dataUrl, folder: 'gallery' } });
        images.push({
          image: result.url,
          caption: captionFromFilename(file.name),
          category,
        });
      } catch (err) {
        failed.push(`${file.name}: ${err instanceof Error ? err.message : 'falha no envio'}`);
      }
    }
    try {
      if (images.length) {
        setProgress(`Salvando ${images.length} foto(s) na galeria…`);
        await addBatch({ data: { images, active: true } });
        await onChanged();
        setNotice(`${images.length} foto(s) adicionada(s) à galeria.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível salvar as fotos.');
    }
    if (failed.length) setError(`Não foi possível enviar: ${failed.join(' | ')}`);
    setProgress('');
    setBusy(false);
  }

  async function removeImage(image: GalleryImage) {
    if (!window.confirm(`Apagar a foto "${image.caption || image.category}" da galeria?`)) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await remove({ data: { id: image.id } });
      if (editing?.id === image.id) setEditing(null);
      await onChanged();
      setNotice('Foto removida da galeria.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível apagar a foto.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <div className="section-title-row" style={{ marginBottom: 12 }}>
        <div>
          <span className="eyebrow">SITE</span>
          <h2 style={{ fontSize: 24 }}>Galeria de inspirações</h2>
        </div>
        <div className="image-upload-row gallery-upload-row">
          <label className="gallery-upload-category">
            Categoria
            <select
              value={category}
              disabled={busy || needsMigration}
              onChange={(e) => setCategory(e.target.value)}
            >
              {categoryOptions.map((option) => (
                <option key={option}>{option}</option>
              ))}
            </select>
          </label>
          <input
            ref={fileInput}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            multiple
            hidden
            onChange={(e) => {
              const files = e.target.files ? Array.from(e.target.files) : [];
              e.target.value = '';
              if (!files.length) return;
              const transfer = new DataTransfer();
              files.forEach((file) => transfer.items.add(file));
              void pickFiles(transfer.files);
            }}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy || needsMigration}
            onClick={() => fileInput.current?.click()}
          >
            {busy ? 'Enviando…' : 'Enviar várias fotos'}
          </Button>
        </div>
      </div>

      <p className="admin-hint">
        Selecione várias fotos de uma vez. Cada foto entra na galeria com o nome do ficheiro como
        legenda (pode editar depois). JPG, PNG, WebP ou GIF — até 4 MB cada.
      </p>

      {progress && (
        <p className="demo-notice" role="status">
          {progress}
        </p>
      )}
      {notice && (
        <p className="demo-notice" role="status">
          {notice}
        </p>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      {editing && (
        <GalleryItemEditor
          key={editing.id}
          initial={editing}
          categoryOptions={categoryOptions}
          onCancel={() => setEditing(null)}
          onSubmit={async (draft) => {
            await update({
              data: {
                id: draft.id,
                image: draft.image,
                caption: draft.caption,
                category: draft.category,
                active: draft.active !== false,
                sortOrder: draft.sortOrder,
              },
            });
            await onChanged();
            setEditing(null);
            setNotice('Foto atualizada.');
          }}
        />
      )}

      <div className="admin-gallery-grid">
        {gallery.map((image) => (
          <article className="admin-gallery-card" key={image.id}>
            <img src={image.image} alt={image.caption || 'Foto da galeria'} loading="lazy" />
            <div className="admin-gallery-meta">
              <small>
                {image.category} · ordem {image.sortOrder} ·{' '}
                {image.active === false ? 'Oculta' : 'Visível'}
              </small>
              <p>{image.caption || 'Sem legenda'}</p>
            </div>
            <div className="admin-order-actions">
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => setEditing(image)}
              >
                Editar
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => void removeImage(image)}
              >
                Apagar
              </Button>
            </div>
          </article>
        ))}
      </div>
      {!gallery.length && (
        <p className="empty-state">Nenhuma foto na galeria. Envie várias fotos de uma vez.</p>
      )}
    </section>
  );
}

function GalleryItemEditor({
  initial,
  categoryOptions,
  onSubmit,
  onCancel,
}: {
  initial: GalleryImage;
  categoryOptions: string[];
  onSubmit: (draft: GalleryImage) => Promise<void>;
  onCancel: () => void;
}) {
  const [caption, setCaption] = useState(initial.caption);
  const [category, setCategory] = useState(initial.category);
  const [sortOrder, setSortOrder] = useState(String(initial.sortOrder));
  const [active, setActive] = useState(initial.active !== false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  return (
    <form
      className="form-stack order-editor product-editor"
      onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        setError('');
        try {
          await onSubmit({
            ...initial,
            caption: caption.trim(),
            category: category.trim() || 'Inspirações',
            active,
            sortOrder: Math.max(0, Math.floor(Number(sortOrder) || 0)),
          });
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Não foi possível salvar a foto.');
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="form-two">
        <label>
          Legenda
          <Input value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={160} />
        </label>
        <label>
          Categoria
          <Input
            list="gallery-category-options"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            maxLength={50}
          />
        </label>
        <label>
          Ordem
          <Input
            type="number"
            min={0}
            max={9999}
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value)}
          />
        </label>
      </div>
      <datalist id="gallery-category-options">
        {categoryOptions.map((option) => (
          <option key={option} value={option} />
        ))}
      </datalist>
      <img className="dialog-product-img" src={initial.image} alt="Pré-visualização da foto" />
      <label className="checkbox">
        <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
        Foto visível na galeria do site
      </label>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="admin-order-actions">
        <Button type="submit" disabled={busy}>
          {busy ? 'Salvando…' : 'Salvar foto'}
        </Button>
        <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}