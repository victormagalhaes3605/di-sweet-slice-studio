import { createFileRoute } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Search } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { ProductCard } from '@/features/bakery/components';
import { catalogQuery } from '@/features/bakery/queries';
import { pageHead } from '@/features/bakery/meta';

export const Route = createFileRoute('/cardapio')({
  head: () =>
    pageHead(
      'Cardápio de encomendas',
      'Escolha bolos caseiros, bolos festivos e tortas artesanais. Personalize tamanhos, recheios e decoração.'
    ),
  loader: ({ context }) => context.queryClient.ensureQueryData(catalogQuery),
  component: Catalog,
});

function Catalog() {
  const [category, setCategory] = useState('Todos');
  const [search, setSearch] = useState('');
  const { data } = useSuspenseQuery(catalogQuery);
  const products = data.products.filter((p) => p.active !== false);
  const tabs = ['Todos', ...Array.from(new Set(products.map((p) => p.category).filter(Boolean)))];
  const filtered = products.filter(
    (p) =>
      (category === 'Todos' || p.category === category) &&
      p.name.toLocaleLowerCase('pt-BR').includes(search.toLocaleLowerCase('pt-BR'))
  );

  return (
    <main className="content-width page-content">
      <div className="section-heading">
        <span className="eyebrow">ESCOLHA SEU PRÓXIMO MOMENTO DOCE</span>
        <h1>Nosso cardápio</h1>
        <p>Receitas artesanais, preparadas especialmente para você.</p>
      </div>
      <div className="catalog-toolbar">
        <div className="category-tabs">
          {tabs.map((c) => (
            <Button
              variant={category === c ? 'default' : 'ghost'}
              key={c}
              onClick={() => setCategory(c)}
            >
              {c}
            </Button>
          ))}
        </div>
        <div className="search-field">
          <Search size={18} />
          <Input
            placeholder="Buscar seu doce favorito"
            aria-label="Buscar por nome"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>
      <div className="products-grid">
        {filtered.map((p) => (
          <ProductCard key={p.id} product={p} disabled={p.active === false} />
        ))}
      </div>
      {filtered.length === 0 && (
        <div className="empty-state">
          <h3>Nenhum doce por aqui</h3>
          <p>Tente outro nome ou categoria.</p>
          <Button
            variant="outline"
            onClick={() => {
              setSearch('');
              setCategory('Todos');
            }}
          >
            Limpar filtros
          </Button>
        </div>
      )}
      <p className="catalog-note">
        Preços e sabores ilustrativos. Encomendas sujeitas à disponibilidade da agenda.
      </p>
    </main>
  );
}
