import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { orderSchema, itemSchema, sizes, isScheduleAllowed, deliveryFee, statuses } from './data';
const isDevelopment = import.meta.env.DEV || process.env['NODE_ENV'] === 'development';
async function requireAdmin(){const {requireAdmin:check}=await import('./admin.server');await check();}
function dbError(context: string, error: { message?: string; code?: string; details?: string } | null): Error {
  if (error) console.error(`[bakery] ${context}`, error);
  const detail = [error?.code, error?.message, error?.details].filter(Boolean).join(' · ');
  return new Error(isDevelopment && detail ? `${context}: ${detail}` : context);
}
export const unlockAdmin=createServerFn({method:'POST'}).inputValidator(z.object({password:z.string().min(1).max(200)})).handler(async({data})=>{ const {verifyAdminPassword,getAdminSession}=await import('./admin.server'); if(!(await verifyAdminPassword(data.password)))return {ok:false}; await (await getAdminSession()).update({unlocked:true}); return {ok:true};});
export const adminSession=createServerFn({method:'GET'}).handler(async()=>{const {getAdminSession}=await import('./admin.server');return {unlocked:Boolean((await getAdminSession()).data.unlocked)};});
export const lockAdmin=createServerFn({method:'POST'}).handler(async()=>{const {getAdminSession}=await import('./admin.server');await (await getAdminSession()).clear();return {ok:true};});
export const getAvailability=createServerFn({method:'GET'}).handler(async()=>{const {supabaseAdmin}=await import('@/integrations/supabase/client.server');const [items,dates]=await Promise.all([supabaseAdmin.from('bakery_availability').select('*'),supabaseAdmin.from('bakery_blocked_dates').select('*')]);if(items.error||dates.error)throw dbError('Não foi possível consultar a agenda.',items.error??dates.error);return {items:items.data??[],dates:(dates.data??[]).map(d=>d.date)};});
export const submitOrder=createServerFn({method:'POST'}).inputValidator(orderSchema).handler(async({data})=>{
  if(!isScheduleAllowed(data.date,data.slot))throw new Error('Escolha uma data e horário com pelo menos 48h de antecedência.');
  const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
  const {loadProducts}=await import('./catalog.server');
  const [blocked,catalog]=await Promise.all([supabaseAdmin.from('bakery_blocked_dates').select('*').eq('date',data.date),loadProducts()]);
  if(blocked.error)throw new Error('Não foi possível consultar a agenda.');
  if(blocked.data?.length)throw new Error('Esta data está sem disponibilidade.');
  const items=data.items.map(item=>{
    const p=catalog.products.find(p=>p.id===item.productId);
    if(!p||p.active===false||!p.flavors.includes(item.flavor))throw new Error('Um sabor está indisponível. Revise seu carrinho.');
    return {...item,name:p.name,price:p.price+(sizes.find(s=>s.id===item.size)?.extra??0)};
  });
  const total=items.reduce((sum,i)=>sum+i.price*i.quantity,0)+deliveryFee(data.fulfillment);
  const code=`DI-${crypto.randomUUID().slice(0,8).toUpperCase()}`;
  const {error}=await supabaseAdmin.from('bakery_orders').insert({code,customer:{name:data.name,phone:data.phone,cpf:data.cpf,address:data.address,zip:data.zip},items,desired_date:data.date,time_slot:data.slot,fulfillment:data.fulfillment,payment_method:data.payment,total,demo:true});
  if(error)throw dbError('Não foi possível salvar sua encomenda. Tente novamente.',error);

  const base={
    code,
    total,
    status:'Aguardando Pagamento' as const,
    demo:true as boolean,
    invoiceUrl:null as string|null,
    pixQrCode:null as string|null,
    pixCopyPaste:null as string|null,
    paymentWarning:null as string|null,
    pixCode:null as string|null,
    qrCode:null as string|null,
    asaasPaymentId:null as string|null,
  };

  const {isAsaasConfigured,createAsaasCharge}=await import('./asaas.server');
  if(!isAsaasConfigured()){
    return {...base,paymentWarning:'Pagamento online indisponível no momento. Sua encomenda foi registrada e a confeitaria entrará em contato para combinar o pagamento.'};
  }

  try{
    const charge=await createAsaasCharge({
      name:data.name,
      cpf:data.cpf,
      phone:data.phone,
      paymentMethod:data.payment,
      value:total,
      dueDate:new Date().toISOString().slice(0,10),
      externalReference:code,
      description:items.map(i=>`${i.quantity}x ${i.name} (${i.size}) - ${i.flavor}`).join('; ').slice(0,500),
    });
    let persistenceWarning:string|null=null;
    try{
      const {error:updateError}=await supabaseAdmin.from('bakery_orders').update({
        demo:false,
        asaas_customer_id:charge.customerId,
        asaas_payment_id:charge.paymentId,
        asaas_invoice_url:charge.invoiceUrl,
        pix_qr_code:charge.pixQrCode,
        pix_copy_paste:charge.pixCopyPaste,
      }).eq('code',code);
      if(updateError)throw updateError;
    }catch(updateError){
      console.error('[asaas] cobrança criada, mas os dados de pagamento não foram salvos (migration 0001 aplicada?)',updateError instanceof Error?updateError.message:updateError);
      persistenceWarning='O pagamento foi gerado, mas não foi possível registrar os detalhes automaticamente. Guarde o código Pix abaixo; a confeitaria confirmará o pagamento manualmente.';
    }
    return {...base,demo:false,invoiceUrl:charge.invoiceUrl,pixQrCode:charge.pixQrCode,pixCopyPaste:charge.pixCopyPaste,pixCode:charge.pixCopyPaste,qrCode:charge.pixQrCode,asaasPaymentId:charge.paymentId,paymentWarning:persistenceWarning};
  }catch(asaasError){
    const detail=asaasError instanceof Error?asaasError.message:'';
    console.error('[asaas] falha ao criar cobrança',detail||asaasError);
    const invalidCpf=/cpf|cnpj/i.test(detail)&&/inv[áa]lido/i.test(detail);
    const paymentWarning=invalidCpf
      ?'CPF inválido para gerar a cobrança. Informe um CPF válido para pagar com Pix ou cartão.'
      :isDevelopment&&detail
        ?`Não foi possível gerar a cobrança automática agora. Detalhe: ${detail.slice(0,180)}`
        :'Sua encomenda foi registrada, mas não foi possível gerar a cobrança automática agora. A confeitaria entrará em contato para combinar o pagamento.';
    return {...base,paymentWarning};
  }
});
export const getOrderPaymentStatus=createServerFn({method:'POST'}).inputValidator(z.object({code:z.string().regex(/^DI-[A-Z0-9]{8}$/),paymentId:z.string().min(1).max(80).optional()})).handler(async({data})=>{
  const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
  const {data:order,error}=await supabaseAdmin.from('bakery_orders').select('id, code, status, paid_at, demo').eq('code',data.code).maybeSingle();
  if(error)throw dbError('Não foi possível consultar o pagamento.',error);
  if(!order)return {status:'Aguardando Pagamento',paid:false,paidAt:null as string|null};
  const paidAt=(order.paid_at as string|null)??null;
  if(order.status==='Confirmada / Em Produção'||order.status==='Pronta'||order.status==='Entregue')return {status:order.status,paid:true,paidAt};
  if(!data.paymentId)return {status:order.status,paid:false,paidAt};
  const {isAsaasConfigured,getAsaasPayment,isAsaasPaymentPaid}=await import('./asaas.server');
  if(!isAsaasConfigured())return {status:order.status,paid:false,paidAt};
  try{
    const payment=await getAsaasPayment(data.paymentId);
    if(payment.externalReference!==data.code||!isAsaasPaymentPaid(payment.status))return {status:order.status,paid:false,paidAt};
    const nextPaidAt=paidAt??new Date().toISOString();
    const {error:updateError}=await supabaseAdmin.from('bakery_orders').update({status:'Confirmada / Em Produção',paid_at:nextPaidAt,demo:false}).eq('id',order.id);
    if(updateError)throw updateError;
    return {status:'Confirmada / Em Produção',paid:true,paidAt:nextPaidAt};
  }catch(paymentError){
    console.error('[asaas] falha ao consultar status do pagamento',paymentError instanceof Error?paymentError.message:paymentError);
    return {status:order.status,paid:false,paidAt};
  }
});
export const getAdminOrders=createServerFn({method:'GET'}).handler(async()=>{await requireAdmin();const {supabaseAdmin}=await import('@/integrations/supabase/client.server');const {data,error}=await supabaseAdmin.from('bakery_orders').select('*').order('desired_date');if(error)throw dbError('Não foi possível carregar as encomendas.',error);return data??[];});
export const updateOrderStatus=createServerFn({method:'POST'}).inputValidator(z.object({id:z.uuid(),status:z.enum(statuses)})).handler(async({data})=>{await requireAdmin();const {supabaseAdmin}=await import('@/integrations/supabase/client.server');const {error}=await supabaseAdmin.from('bakery_orders').update({status:data.status}).eq('id',data.id);if(error)throw new Error('Não foi possível atualizar.');return {ok:true};});
const adminOrderInput=z.object({
  name:z.string().trim().min(1).max(100),
  phone:z.string().trim().max(20),
  cpf:z.string().trim().max(14),
  address:z.string().trim().max(250),
  zip:z.string().trim().max(9),
  date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/,'Informe uma data válida.'),
  slot:z.enum(['10h às 13h','14h às 17h']),
  fulfillment:z.enum(['Retirada','Entrega']),
  payment:z.enum(['Pix','Cartão']),
  status:z.enum(statuses),
  items:z.array(itemSchema).min(1).max(30),
  demo:z.boolean(),
});
async function resolveAdminOrderItems(items:z.infer<typeof itemSchema>[],fulfillment:string){
  const {loadProducts}=await import('./catalog.server');
  const {products:catalog}=await loadProducts();
  const resolved=items.map(item=>{
    const product=catalog.find(p=>p.id===item.productId);
    if(!product)throw new Error('Produto inválido.');
    if(!product.flavors.includes(item.flavor))throw new Error(`Sabor inválido para ${product.name}.`);
    return {...item,name:product.name,price:product.price+(sizes.find(s=>s.id===item.size)?.extra??0)};
  });
  const total=resolved.reduce((sum,i)=>sum+i.price*i.quantity,0)+deliveryFee(fulfillment);
  return {items:resolved,total};
}
function adminOrderCustomer(data:z.infer<typeof adminOrderInput>){return {name:data.name,phone:data.phone,cpf:data.cpf,address:data.address,zip:data.zip};}
export const createAdminOrder=createServerFn({method:'POST'}).inputValidator(adminOrderInput).handler(async({data})=>{
  await requireAdmin();
  const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
  const {items,total}=await resolveAdminOrderItems(data.items,data.fulfillment);
  const code=`DI-${crypto.randomUUID().slice(0,8).toUpperCase()}`;
  const {error}=await supabaseAdmin.from('bakery_orders').insert({code,customer:adminOrderCustomer(data),items,desired_date:data.date,time_slot:data.slot,fulfillment:data.fulfillment,payment_method:data.payment,status:data.status,total,demo:data.demo});
  if(error)throw dbError('Não foi possível criar a encomenda.',error);
  return {ok:true,code};
});
export const updateAdminOrder=createServerFn({method:'POST'}).inputValidator(adminOrderInput.extend({id:z.uuid()})).handler(async({data})=>{
  await requireAdmin();
  const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
  const {items,total}=await resolveAdminOrderItems(data.items,data.fulfillment);
  const {error}=await supabaseAdmin.from('bakery_orders').update({customer:adminOrderCustomer(data),items,desired_date:data.date,time_slot:data.slot,fulfillment:data.fulfillment,payment_method:data.payment,status:data.status,total,demo:data.demo}).eq('id',data.id);
  if(error)throw dbError('Não foi possível atualizar a encomenda.',error);
  return {ok:true};
});
export const deleteAdminOrder=createServerFn({method:'POST'}).inputValidator(z.object({id:z.uuid()})).handler(async({data})=>{
  await requireAdmin();
  const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
  const {error}=await supabaseAdmin.from('bakery_orders').delete().eq('id',data.id);
  if(error)throw dbError('Não foi possível apagar a encomenda.',error);
  return {ok:true};
});
export const setProductActive=createServerFn({method:'POST'}).inputValidator(z.object({id:z.enum(['brigadeiro','morango','limao','cenoura']),active:z.boolean()})).handler(async({data})=>{await requireAdmin();const {supabaseAdmin}=await import('@/integrations/supabase/client.server');const {error}=await supabaseAdmin.from('bakery_availability').update({active:data.active}).eq('id',data.id);if(error)throw new Error('Não foi possível atualizar.');return {ok:true};});
export const blockDate=createServerFn({method:'POST'}).inputValidator(z.object({date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),blocked:z.boolean()})).handler(async({data})=>{await requireAdmin();const {supabaseAdmin}=await import('@/integrations/supabase/client.server');const result=data.blocked?await supabaseAdmin.from('bakery_blocked_dates').upsert({date:data.date}):await supabaseAdmin.from('bakery_blocked_dates').delete().eq('date',data.date);if(result.error)throw new Error('Não foi possível atualizar a agenda.');return {ok:true};});
