import { createFileRoute, Link } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import { ArrowRight, Clock, Heart, Leaf, CakeSlice, MessageCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { whatsapp } from '@/features/bakery/data';
import { catalogQuery } from '@/features/bakery/queries';
import { ProductCard, Steps } from '@/features/bakery/components';
import { pageHead } from '@/features/bakery/meta';

export const Route = createFileRoute('/')({
  head: () =>
    pageHead(
      'Bolos e tortas por encomenda',
      'Bolos e tortas artesanais da Di. Personalize seu doce e agende sua encomenda com carinho e pelo menos 48h de antecedência.'
    ),
  loader: ({ context }) => context.queryClient.ensureQueryData(catalogQuery),
  component: Home,
});

function Home() {
  const { data } = useSuspenseQuery(catalogQuery);
  const bannerImage = data.bannerImage || '/images/di-hero.png';
  const products = data.products.filter((product) => product.active !== false);
  const gallery = (data.gallery ?? []).filter((image) => image.active !== false).slice(0, 4);

  return (
    <>
      <section className="hero">
        <img
          className="hero-image"
          src={bannerImage}
          alt="Bolo artesanal de chocolate com frutas frescas e torta de limão"
        />
        <div className="hero-inner">
          <span className="hero-eyebrow">
            <span />
            FEITO À MÃO. FEITO COM AFETO.
          </span>
          <h1>
            Bolos e tortas
            <br />
            da <em>Di.</em>
          </h1>
          <p>
            Para celebrar, presentear ou simplesmente
            <br className="desktop-break" /> deixar o dia mais doce.
          </p>
          <Button size="lg" asChild>
            <Link to="/cardapio">
              Fazer encomenda <ArrowRight />
            </Link>
          </Button>
          <div className="hero-notice">
            <Clock size={15} />
            <span>
              Encomendas com pelo menos <b>48h de antecedência</b>
            </span>
          </div>
        </div>
        <div className="hero-stamp">
          <Heart size={22} />
          <span>
            feito com
            <br />
            <em>carinho</em>
          </span>
        </div>
      </section>

      <div className="trust-strip">
        <span>
          <CakeSlice />
          100% artesanal
        </span>
        <i />
        <span>
          <Leaf />
          Ingredientes selecionados
        </span>
        <i />
        <span>
          <Heart />
          Feito especialmente para você
        </span>
      </div>

      <section className="favorites content-width">
        <div className="section-title-row">
          <div>
            <span className="eyebrow">OS FAVORITOS DE QUEM AMA UM DOCE</span>
            <h2>
              Mais encomendados <Heart className="heading-heart" />
            </h2>
            <p>Receitas que conquistam no primeiro pedaço.</p>
          </div>
          <Button variant="link" asChild>
            <Link to="/cardapio">
              Ver todo o cardápio <ArrowRight />
            </Link>
          </Button>
        </div>
        <div className="products-grid">
          {products.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>
      </section>

      {gallery.length > 0 && (
        <section className="home-gallery content-width">
          <div className="section-title-row">
            <div>
              <span className="eyebrow">INSPIRAÇÕES PARA A SUA FESTA</span>
              <h2>
                Um pouco do que já saiu do forno <Heart className="heading-heart" />
              </h2>
              <p>Temas, flores, frutas e muito carinho em cada detalhe.</p>
            </div>
            <Button variant="link" asChild>
              <Link to="/galeria">
                Ver galeria completa <ArrowRight />
              </Link>
            </Button>
          </div>
          <div className="home-gallery-grid">
            {gallery.map((image) => (
              <Link to="/galeria" key={image.id} className="home-gallery-item">
                <img src={image.image} alt={image.caption || 'Encomenda da Di'} loading="lazy" />
                <span>{image.caption || image.category}</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      <Steps />

      <section className="affection-section content-width">
        <span className="eyebrow">UMA ENCOMENDA, MUITAS POSSIBILIDADES</span>
        <h2>
          Seu momento merece
          <br />
          um doce especial.
        </h2>
        <p>Conte sua ideia para a Di. A gente cuida dos detalhes.</p>
        <Button variant="outline" asChild>
          <a href={whatsapp} target="_blank" rel="noreferrer">
            <MessageCircle />
            Vamos conversar
          </a>
        </Button>
      </section>
    </>
  );
}
