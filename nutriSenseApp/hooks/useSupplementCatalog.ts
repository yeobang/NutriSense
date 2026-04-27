import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '@/lib/supabase';
import type { Tables } from '@/types/database';

// ---------------------------------------------------------------------------
// useSupplementCatalog — read-only hook for the global supplement catalog.
//
// Fetches from: public.supplements_catalog (RLS: all authenticated users read)
// Write path:   BLOCKED — catalog is service_role-only (see below).
//
// The catalog is a global reference dataset (~23 items at MVP; up to ~200
// before pagination is needed per api-contracts.md). It is safe to load the
// full catalog into memory for display in search and manual-entry flows.
//
// Options:
//   category — filter by supplement category
//   searchQuery — client-side substring filter on name + aliases
//                 (server-side fuzzy search is a future enhancement)
//
// Loading states:
//   isLoading: true  → skeleton list should be shown
//   items: []        → empty catalog (seed not applied or no results match filter)
//   error: Error     → network or auth error
// ---------------------------------------------------------------------------

export type CatalogItem = Tables<'supplements_catalog'>;

interface UseSupplementCatalogOptions {
  category?: CatalogItem['category'];
  searchQuery?: string;
}

interface UseSupplementCatalogResult {
  items: CatalogItem[];
  isLoading: boolean;
  error: Error | null;
  refetch: () => Promise<void>;
}

export function useSupplementCatalog(
  options: UseSupplementCatalogOptions = {}
): UseSupplementCatalogResult {
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  // Stable ref for the search query to avoid re-fetch on every keystroke.
  // The caller should debounce the search input before passing it here.
  const categoryRef = useRef(options.category);
  categoryRef.current = options.category;

  const fetchCatalog = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    let query = supabase
      .from('supplements_catalog')
      .select('*')
      .order('name', { ascending: true });

    if (categoryRef.current) {
      query = query.eq('category', categoryRef.current);
    }

    const { data, error: dbError } = await query;

    if (dbError) {
      setError(new Error(dbError.message));
      setItems([]);
    } else {
      let results: CatalogItem[] = data ?? [];

      // Client-side substring filter on name and aliases.
      // Replace with server-side full-text search when catalog exceeds ~200 items.
      if (options.searchQuery?.trim()) {
        const q = options.searchQuery.trim().toLowerCase();
        results = results.filter(
          (item) =>
            item.name.toLowerCase().includes(q) ||
            item.aliases.some((alias) => alias.toLowerCase().includes(q))
        );
      }

      setItems(results);
    }

    setIsLoading(false);
  }, [options.category, options.searchQuery]);

  useEffect(() => {
    fetchCatalog();
  }, [fetchCatalog]);

  return { items, isLoading, error, refetch: fetchCatalog };
}
