
import { z } from 'zod';
export const brand = 'Bolos e tortas da Di';
export const whatsapp = 'https://wa.me/5521986413022';
export const categories = ['Todos', 'Bolos Caseiros', 'Bolos Festivos', 'Tortas'];
export const products = [
 {id:'brigadeiro',name:'Bolo de Brigadeiro',category:'Bolos Festivos',description:'Massa de chocolate fofinha, recheio cremoso e muito brigadeiro.',price:110,image:'/images/di-brigadeiro.webp',badge:'O queridinho',flavors:['Chocolate','Chocolate com doce de leite']},
 {id:'morango',name:'Bolo de Ninho com Morango',category:'Bolos Festivos',description:'A delicadeza do creme de Ninho com morangos fresquinhos.',price:120,image:'/images/di-morango.webp',badge:'Feito para celebrar',flavors:['Baunilha com Ninho','Baunilha com chantilly']},
 {id:'limao',name:'Torta de Limão',category:'Tortas',description:'Base crocante, creme de limão e um suspiro de merengue.',price:85,image:'/images/di-limao.webp',badge:'Na medida certa',flavors:['Tradicional','Limão siciliano']},
 {id:'cenoura',name:'Bolo de Cenoura',category:'Bolos Caseiros',description:'Sabor de casa, com aquela cobertura generosa de chocolate.',price:55,image:'/images/di-cenoura.webp',badge:'Sabor de casa',flavors:['Chocolate','Brigadeiro']},
];
export type Product = {id:string;name:string;category:string;description:string;price:number;image:string;badge:string;flavors:string[];active?:boolean;sortOrder?:number};
export type GalleryImage = {id:string;image:string;caption:string;category:string;sortOrder:number;active?:boolean};
export const sizes = [{id:'P',label:'P · 1 kg',extra:0},{id:'M',label:'M · 1,5 kg',extra:25},{id:'G',label:'G · 2 kg',extra:50}];
export const money = (value:number) => new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(value);
export const dayKey = (date:Date) => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
export function isDateAllowed(date:Date, now=new Date(), blocked:string[]=[]){ const earliest=new Date(now); earliest.setHours(0,0,0,0); earliest.setDate(earliest.getDate()+2); return date>=earliest && !blocked.includes(dayKey(date)); }
export function isScheduleAllowed(date:string, slot:string, now=new Date()){ const hour=slot==='10h às 13h'?10:14; return new Date(`${date}T${String(hour).padStart(2,'0')}:00:00-03:00`).getTime()>=now.getTime()+48*60*60*1000; }
export const itemSchema=z.object({productId:z.string().max(40),size:z.enum(['P','M','G']),flavor:z.string().max(100),message:z.string().max(120),notes:z.string().max(500),quantity:z.number().int().min(1).max(20)});
export type CartItem=z.infer<typeof itemSchema>;
export function isValidCpf(value:string){const digits=value.replace(/\D/g,'');if(!/^\d{11}$/.test(digits)||/^(\d)\1{10}$/.test(digits))return false;const calc=(len:number)=>{let sum=0;for(let i=0;i<len;i++)sum+=Number(digits[i])*(len+1-i);const rest=(sum*10)%11;return rest===10?0:rest;};return calc(9)===Number(digits[9])&&calc(10)===Number(digits[10]);}
export const orderSchema=z.object({items:z.array(itemSchema).min(1).max(30),date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),slot:z.enum(['10h às 13h','14h às 17h']),fulfillment:z.enum(['Retirada','Entrega']),payment:z.enum(['Pix','Cartão']),name:z.string().trim().min(3).max(100),phone:z.string().regex(/^\d{10,11}$/,'Informe um WhatsApp válido.'),cpf:z.string().regex(/^\d{11}$/,'Informe os 11 dígitos do CPF.'),address:z.string().max(250),zip:z.string().max(9)}).superRefine((v,ctx)=>{if(!isValidCpf(v.cpf))ctx.addIssue({code:'custom',message:'CPF inválido. Confira os 11 dígitos.',path:['cpf']});if(v.fulfillment==='Entrega' && (v.address.trim().length<8 || !/^\d{8}$/.test(v.zip.replace(/\D/g,''))))ctx.addIssue({code:'custom',message:'Informe endereço completo e CEP válido.',path:['address']});});
export type OrderInput=z.infer<typeof orderSchema>;
export const itemPrice=(item:CartItem,catalog:Product[]=products)=>{const product=catalog.find(p=>p.id===item.productId);return (product?.price??0)+(sizes.find(s=>s.id===item.size)?.extra??0);};
export const deliveryFee=(mode:string)=>mode==='Entrega'?15:0;
export const statuses=['Aguardando Pagamento','Confirmada / Em Produção','Pronta','Entregue'] as const;
