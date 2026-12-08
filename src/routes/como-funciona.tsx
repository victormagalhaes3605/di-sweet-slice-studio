import { createFileRoute, Link } from '@tanstack/react-router';
import { Steps } from '@/features/bakery/components';
import { Button } from '@/components/ui/button';
import { pageHead } from '@/features/bakery/meta';
export const Route=createFileRoute('/como-funciona')({head:()=>pageHead('Como encomendar','Escolha seu bolo, reserve a data e confirme sua encomenda. Entrega ou retirada agendada, com antecedência mínima de 48 horas.'),component:()=> <main className="page-content"><Steps/><div className="content-width order-info"><h2>Um pouquinho de planejamento,<br/>muito sabor.</h2><p>Precisamos de pelo menos 48 horas para preparar sua encomenda. A data fica reservada após a confirmação do pagamento. Entregas e retiradas são combinadas no horário escolhido.</p><p>Tem alguma alergia ou restrição alimentar? Inclua nas observações e converse com a Di antes de confirmar.</p><Button asChild size="lg"><Link to="/cardapio">Escolher meu doce</Link></Button></div></main>});
