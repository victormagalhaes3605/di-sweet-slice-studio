import { createFileRoute } from '@tanstack/react-router';
import { MessageCircle, Clock, MapPin } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { whatsapp } from '@/features/bakery/data';
import { pageHead } from '@/features/bakery/meta';
export const Route=createFileRoute('/contato')({head:()=>pageHead('Fale com a Di','Fale com Bolos e tortas da Di pelo WhatsApp para tirar dúvidas sobre sabores, personalizações, entrega e retirada.'),component:()=> <main className="content-width page-content contact-page"><span className="eyebrow">VAI SER UM PRAZER TE ATENDER</span><h1>Vamos adoçar<br/>esse momento?</h1><p>Uma ideia especial, uma dúvida sobre sabores ou um pedido cheio de detalhes. Pode contar para a Di.</p><Button size="lg" asChild><a href={whatsapp} target="_blank" rel="noreferrer"><MessageCircle/>Falar no WhatsApp</a></Button><div className="contact-details"><p><MessageCircle/> (21) 9 8641-3022</p><p><Clock/> Atendimento e retirada sob agendamento</p><p><MapPin/> Consulte a entrega para seu bairro</p></div></main>});
