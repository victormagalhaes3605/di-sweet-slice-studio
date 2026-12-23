const SANDBOX_URL = "https://sandbox.asaas.com/api/v3";
const PRODUCTION_URL = "https://api.asaas.com/api/v3";

type AsaasBillingType = "PIX" | "CREDIT_CARD" | "UNDEFINED";

interface AsaasCustomer {
  id?: string;
  name?: string;
  cpfCnpj?: string;
  mobilePhone?: string;
}

interface AsaasPayment {
  id?: string;
  invoiceUrl?: string;
  status?: string;
  billingType?: string;
  value?: number;
  externalReference?: string | null;
  customer?: string;
}

interface AsaasPixQrCode {
  encodedImage?: string;
  payload?: string;
  expirationDate?: string;
}

interface AsaasList<T> {
  data?: T[];
  totalCount?: number;
}

export interface AsaasWebhookPayment {
  id?: string;
  externalReference?: string | null;
  status?: string;
  billingType?: string;
}

export interface AsaasWebhookPayload {
  event?: string;
  payment?: AsaasWebhookPayment;
}

export type AsaasWebhookResult = {
  event: string;
  action: string;
  orderCode?: string;
};

export interface AsaasChargeInput {
  name: string;
  cpf: string;
  phone: string;
  paymentMethod: "Pix" | "Cartão";
  value: number;
  dueDate: string;
  externalReference: string;
  description: string;
}

export interface AsaasChargeResult {
  customerId: string;
  paymentId: string;
  invoiceUrl: string | null;
  pixQrCode: string | null;
  pixCopyPaste: string | null;
}

export class AsaasError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "AsaasError";
    this.status = status;
  }
}

function apiKey(): string | undefined {
  const raw = process.env["ASAAS_API_KEY"]?.trim().replace(/^\\+/, "");
  if (!raw) return undefined;
  return /^aact_/i.test(raw) ? `$${raw}` : raw;
}

export function isAsaasConfigured(): boolean {
  return Boolean(apiKey());
}

function asaasBaseUrl(): string {
  const env = (process.env["ASAAS_ENV"] ?? "sandbox").trim().toLowerCase();
  return env === "production" ? PRODUCTION_URL : SANDBOX_URL;
}

async function asaasRequest<T>(
  path: string,
  init?: { method?: string; body?: unknown },
): Promise<T> {
  const key = apiKey();
  if (!key) throw new AsaasError("Asaas não configurada.", 0);

  const response = await fetch(`${asaasBaseUrl()}${path}`, {
    method: init?.method ?? "GET",
    headers: {
      "Content-Type": "application/json",
      "User-Agent": "di-sweet-slice-studio",
      access_token: key,
    },
    ...(init?.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
  });

  const text = await response.text();
  if (!response.ok) {
    // Never include the access token in the message.
    throw new AsaasError(
      `Asaas ${response.status}: ${text.slice(0, 300)}`,
      response.status,
    );
  }
  return (text ? JSON.parse(text) : {}) as T;
}

async function findOrCreateCustomer(input: {
  name: string;
  cpf: string;
  phone: string;
}): Promise<string> {
  const search = await asaasRequest<AsaasList<AsaasCustomer>>(
    `/customers?cpfCnpj=${encodeURIComponent(input.cpf)}&limit=1`,
  );
  const existing = search.data?.[0];
  if (existing?.id) return existing.id;

  const created = await asaasRequest<AsaasCustomer>("/customers", {
    method: "POST",
    body: {
      name: input.name,
      cpfCnpj: input.cpf,
      mobilePhone: input.phone,
    },
  });
  if (!created.id) throw new AsaasError("Asaas não retornou o ID do cliente.", 0);
  return created.id;
}

export async function createAsaasCharge(
  input: AsaasChargeInput,
): Promise<AsaasChargeResult> {
  const customerId = await findOrCreateCustomer({
    name: input.name,
    cpf: input.cpf,
    phone: input.phone,
  });

  // Cartão fica em "UNDEFINED" para o cliente escolher/pagar pelo link da fatura
  // da Asaas, sem trafegar dados de cartão pelo nosso servidor.
  const billingType: AsaasBillingType =
    input.paymentMethod === "Pix" ? "PIX" : "UNDEFINED";

  const payment = await asaasRequest<AsaasPayment>("/payments", {
    method: "POST",
    body: {
      customer: customerId,
      billingType,
      value: input.value,
      dueDate: input.dueDate,
      externalReference: input.externalReference,
      description: input.description,
    },
  });
  if (!payment.id) throw new AsaasError("Asaas não retornou o ID da cobrança.", 0);

  let pixQrCode: string | null = null;
  let pixCopyPaste: string | null = null;
  if (billingType === "PIX") {
    try {
      const qr = await asaasRequest<AsaasPixQrCode>(
        `/payments/${payment.id}/pixQrCode`,
      );
      pixQrCode = qr.encodedImage ?? null;
      pixCopyPaste = qr.payload ?? null;
    } catch (error) {
      console.error(
        "[asaas] falha ao obter QR Code Pix",
        error instanceof Error ? error.message : error,
      );
    }
  }

  return {
    customerId,
    paymentId: payment.id,
    invoiceUrl: payment.invoiceUrl ?? null,
    pixQrCode,
    pixCopyPaste,
  };
}

export interface AsaasPaymentStatus {
  id?: string;
  status?: string;
  externalReference?: string | null;
}

export async function getAsaasPayment(
  paymentId: string,
): Promise<AsaasPaymentStatus> {
  return asaasRequest<AsaasPaymentStatus>(
    `/payments/${encodeURIComponent(paymentId)}`,
  );
}

const PAID_PAYMENT_STATUSES = new Set([
  "RECEIVED",
  "CONFIRMED",
  "RECEIVED_IN_CASH",
]);

export function isAsaasPaymentPaid(status: string | undefined): boolean {
  return typeof status === "string" && PAID_PAYMENT_STATUSES.has(status);
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i += 1) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return result === 0;
}

export function verifyAsaasWebhookToken(header: string | null): boolean {
  const expected = process.env["ASAAS_WEBHOOK_TOKEN"];
  if (!expected || !header) return false;
  return safeEqual(header, expected);
}

const CONFIRMED_EVENTS = new Set(["PAYMENT_RECEIVED", "PAYMENT_CONFIRMED"]);
const REVERSED_EVENTS = new Set([
  "PAYMENT_OVERDUE",
  "PAYMENT_DELETED",
  "PAYMENT_REFUNDED",
]);

export async function handleAsaasWebhook(
  payload: AsaasWebhookPayload,
): Promise<AsaasWebhookResult> {
  const event = typeof payload.event === "string" ? payload.event : "";
  if (!event) return { event: "unknown", action: "ignored" };
  if (!CONFIRMED_EVENTS.has(event) && !REVERSED_EVENTS.has(event)) {
    return { event, action: "ignored" };
  }

  const payment = payload.payment ?? {};
  const paymentId =
    typeof payment.id === "string" && payment.id ? payment.id : null;
  const orderCode =
    typeof payment.externalReference === "string" && payment.externalReference
      ? payment.externalReference
      : null;
  if (!paymentId && !orderCode) {
    return { event, action: "ignored-no-reference" };
  }

  const { supabaseAdmin } = await import(
    "@/integrations/supabase/client.server"
  );

  const select = "id, code, status, paid_at";
  const byCode = orderCode
    ? await supabaseAdmin
        .from("bakery_orders")
        .select(select)
        .eq("code", orderCode)
        .maybeSingle()
    : null;
  if (byCode?.error) throw byCode.error;
  let order = byCode?.data ?? null;

  if (!order && paymentId) {
    // A coluna asaas_payment_id só existe após a migration 0001; se faltar,
    // seguimos sem quebrar o webhook (a busca por código já cobre o caso normal).
    try {
      const byPayment = await supabaseAdmin
        .from("bakery_orders")
        .select(select)
        .eq("asaas_payment_id", paymentId)
        .maybeSingle();
      if (byPayment.error) throw byPayment.error;
      order = byPayment.data ?? null;
    } catch (lookupError) {
      console.error(
        "[asaas] busca por asaas_payment_id indisponível (migration 0001 aplicada?)",
        lookupError instanceof Error ? lookupError.message : lookupError,
      );
    }
  }

  if (!order) {
    return { event, action: "order-not-found", ...(orderCode ? { orderCode } : {}) };
  }

  const nowIso = new Date().toISOString();

  if (CONFIRMED_EVENTS.has(event)) {
    const update: { paid_at: string; status?: string; demo: false } = {
      paid_at: order.paid_at ?? nowIso,
      demo: false,
    };
    if (order.status !== "Pronta" && order.status !== "Entregue") {
      update.status = "Confirmada / Em Produção";
    }
    const { error } = await supabaseAdmin
      .from("bakery_orders")
      .update(update)
      .eq("id", order.id);
    if (error) throw error;

    if (paymentId) {
      const { error: storeError } = await supabaseAdmin
        .from("bakery_orders")
        .update({ asaas_payment_id: paymentId })
        .eq("id", order.id);
      if (storeError) {
        console.error(
          "[asaas] não foi possível salvar asaas_payment_id (migration 0001 aplicada?)",
          storeError.message,
        );
      }
    }

    return { event, action: "confirmed", orderCode: order.code };
  }

  if (event === "PAYMENT_OVERDUE") {
    // Pedido segue "Aguardando Pagamento"; não rebaixamos estados avançados.
    return { event, action: "ignored-overdue", orderCode: order.code };
  }

  const { error } = await supabaseAdmin
    .from("bakery_orders")
    .update({ status: "Aguardando Pagamento", paid_at: null })
    .eq("id", order.id);
  if (error) throw error;
  return { event, action: "reversed", orderCode: order.code };
}
