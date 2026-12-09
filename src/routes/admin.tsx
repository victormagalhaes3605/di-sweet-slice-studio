import { createFileRoute } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { useState } from 'react';
import { queryOptions, useSuspenseQuery, useQueryClient } from '@tanstack/react-query';
import { LockKeyhole, LogOut, CalendarDays } from 'lucide-react';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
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
  setProductActive,
  blockDate,
} from '@/features/bakery/orders.functions';
import { products, statuses, money, dayKey } from '@/features/bakery/data';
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

function AdminPanel() {
  const { data: orders } = useSuspenseQuery(ordersQuery);
  const { data: availability } = useSuspenseQuery(availQuery);
  const client = useQueryClient();
  const change = useServerFn(updateOrderStatus);
  const toggle = useServerFn(setProductActive);
  const block = useServerFn(blockDate);
  const [filter, setFilter] = useState('Todos');
  const [selected, setSelected] = useState<string | null>(null);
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

      <div className="admin-layout">
        <section>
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
                    <Button
                      variant="link"
                      onClick={() => setSelected(selected === o.id ? null : o.id)}
                    >
                      {selected === o.id ? 'Fechar detalhes' : 'Ver detalhes'}
                    </Button>
                  </div>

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
          {products.map((p) => (
            <div className="product-switch" key={p.id}>
              <img src={p.image} alt="" />
              <span>{p.name}</span>
              <Switch
                aria-label={`Ativar ${p.name}`}
                disabled={busy}
                checked={availability.items.find((i) => i.id === p.id)?.active ?? true}
                onCheckedChange={(active) =>
                  action(() =>
                    toggle({
                      data: {
                        id: p.id as 'brigadeiro' | 'morango' | 'limao' | 'cenoura',
                        active,
                      },
                    })
                  )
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
    </>
  );
}