import { queryOptions } from '@tanstack/react-query';
import { getAdminCatalog, getCatalog } from './products.functions';

export const catalogQuery = queryOptions({
  queryKey: ['catalog'],
  queryFn: () => getCatalog(),
  staleTime: 0,
});

export const adminCatalogQuery = queryOptions({
  queryKey: ['admin-catalog'],
  queryFn: () => getAdminCatalog(),
  staleTime: 0,
});
