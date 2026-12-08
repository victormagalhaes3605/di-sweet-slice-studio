import { describe, it, expect } from 'vitest';
import { isDateAllowed,isScheduleAllowed,itemPrice,deliveryFee,orderSchema } from './data';
describe('Encomendas',()=>{
 it('bloqueia datas passadas e o dia seguinte',()=>{const now=new Date(2026,11,8,16);expect(isDateAllowed(new Date(2026,11,7),now)).toBe(false);expect(isDateAllowed(new Date(2026,11,9),now)).toBe(false);expect(isDateAllowed(new Date(2026,11,10),now)).toBe(true);});
 it('exige 48 horas reais antes do horário de retirada',()=>{const now=new Date('2026-12-08T16:00:00-03:00');expect(isScheduleAllowed('2026-12-10','14h às 17h',now)).toBe(false);expect(isScheduleAllowed('2026-12-11','10h às 13h',now)).toBe(true);});
 it('bloqueia dias com agenda cheia',()=>{expect(isDateAllowed(new Date(2026,11,11),new Date(2026,11,8),['2026-12-11'])).toBe(false);});
 it('calcula tamanho médio de brigadeiro e entrega ilustrativa',()=>{expect(itemPrice({productId:'brigadeiro',size:'M',flavor:'Chocolate',message:'',notes:'',quantity:1})).toBe(135);expect(deliveryFee('Entrega')).toBe(15);expect(deliveryFee('Retirada')).toBe(0);});
 it('exige endereço e CEP para entrega',()=>{const input={items:[{productId:'brigadeiro',size:'P',flavor:'Chocolate',message:'',notes:'',quantity:1}],date:'2026-12-12',slot:'10h às 13h',fulfillment:'Entrega',payment:'Pix',name:'Maria Silva',phone:'21999999999',cpf:'12345678901',address:'',zip:''};expect(orderSchema.safeParse(input).success).toBe(false);expect(orderSchema.safeParse({...input,address:'Rua das Flores, 10, Centro',zip:'20000000'}).success).toBe(true);});
});
