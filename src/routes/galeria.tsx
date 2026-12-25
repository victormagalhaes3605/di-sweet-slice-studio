import { createFileRoute, Link } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ArrowRight, Camera, ChevronLeft, ChevronRight, Heart, MessageCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { catalogQuery } from '@/features/bakery/queries';
import { pageHead } from '@/features/bakery/meta';
import { whatsapp, type GalleryImage } from '@/features/bakery/data';

export const Route = createFileRoute('/galeria')({
  head: () =>
    pageHead(
      'Galeria de encomendas',
      'Inspirações de bolos e tortas artesanais feitos pela Di: temas infantis, bolos florais, frutas, salgados e mesas de festa.'
    ),
  loader: ({ context }) => context.queryClient.ensureQueryData(catalogQuery),
  component: Gallery,
});

function Gallery() {
  const { data } = useSuspenseQuery(catalogQuery);
  const gallery = (data.gallery ?? []).filter((image) => image.active !== false);
  const categories = ['Todas', ...Array.from(new Set(gallery.map((image) => image.category)))];
  const [category, setCategory] = useState('Todas');
  const [selected, setSelected] = useState<number | null>(null);
  const filtered =
    category === 'Todas' ? gallery : gallery.filter((image) => image.category === category);
  const current = selected === null ? null : filtered[selected] ?? null;

  function move(step: number) {
    if (selected === null || filtered.length === 0) return;
    setSelected((selected + step + filtered.length) % filtered.length);
  }

  return (
    <main className="content-width page-content">
      <div className="section-heading gallery-heading">
        <span className="eyebrow">
          <Camera size={14} /> FEITO COM CARINHO, PARA MOMENTOS ESPECIAIS
        </span>
        <h1>Galeria de inspirações</h1>
        <p>
          Uma seleção das nossas encomendas: bolos temáticos, florais, bolos de frutas, salgados
          e mesas de festa. Use as fotos como inspiração e fale com a Di para personalizar o seu.
        </p>
      </div>

      {categories.length > 2 && (
        <div className="category-tabs gallery-filters">
          {categories.map((item) => (
            <Button
              key={item}
              size="sm"
              variant={category === item ? 'default' : 'ghost'}
              onClick={() => {
                setCategory(item);
                setSelected(null);
              }}
            >
              {item}
            </Button>
          ))}
        </div>
      )}

      {filtered.length > 0 ? (
        <div className="gallery-grid">
          {filtered.map((image, index) => (
            <GalleryCard image={image} key={image.id} onOpen={() => setSelected(index)} />
          ))}
        </div>
      ) : (
        <div className="empty-state">
          <Camera size={30} />
          <h3>A galeria está a ser preparada</h3>
          <p>Em breve novas fotos das encomendas da Di.</p>
        </div>
      )}

      <section className="gallery-cta">
        <Heart className="heading-heart" />
        <span className="eyebrow">GOSTOU DE UMA IDEIA?</span>
        <h2>O seu bolo também pode estar aqui.</h2>
        <p>
          Conte o tema, o tamanho e a data da sua festa. A Di prepara tudo com carinho e pelo menos
          48h de antecedência.
        </p>
        <div className="gallery-cta-actions">
          <Button size="lg" asChild>
            <a href={whatsapp} target="_blank" rel="noreferrer">
              <MessageCircle /> Falar com a Di
            </a>
          </Button>
          <Button variant="outline" size="lg" asChild>
            <Link to="/cardapio">
              Ver cardápio <ArrowRight />
            </Link>
          </Button>
        </div>
      </section>

      <Dialog open={current !== null} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent className="gallery-dialog">
          {current && (
            <>
              <DialogHeader>
                <DialogTitle>{current.caption || 'Encomenda da Di'}</DialogTitle>
                <DialogDescription>
                  {current.category} · foto real de encomenda
                </DialogDescription>
              </DialogHeader>
              <div className="gallery-dialog-image">
                <img src={current.image} alt={current.caption || 'Foto de encomenda da Di'} />
                {filtered.length > 1 && (
                  <>
                    <Button
                      type="button"
                      variant="secondary"
                      size="icon"
                      className="gallery-nav gallery-nav-prev"
                      aria-label="Foto anterior"
                      onClick={() => move(-1)}
                    >
                      <ChevronLeft />
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="icon"
                      className="gallery-nav gallery-nav-next"
                      aria-label="Próxima foto"
                      onClick={() => move(1)}
                    >
                      <ChevronRight />
                    </Button>
                  </>
                )}
              </div>
              <p className="gallery-counter">
                {(selected ?? 0) + 1} de {filtered.length}
              </p>
            </>
          )}
        </DialogContent>
      </Dialog>
    </main>
  );
}

function GalleryCard({ image, onOpen }: { image: GalleryImage; onOpen: () => void }) {
  return (
    <button type="button" className="gallery-card" onClick={onOpen}>
      <img src={image.image} alt={image.caption || 'Bolo artesanal da Di'} loading="lazy" />
      <span className="gallery-card-info">
        <small>{image.category}</small>
        <strong>{image.caption || 'Encomenda da Di'}</strong>
      </span>
    </button>
  );
}
