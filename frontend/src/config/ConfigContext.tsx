import { createContext, useContext, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { API_BASE_URL } from '../api/client';
import { configApi } from '../api/config';
import { normalizeError } from '../api/errors';
import type { AppConfig } from '../api/types';
import { Button } from '../components/ui/Button';
import { PageLoader } from '../components/ui/States';
import { configureFormat } from '../utils/format';

const ConfigContext = createContext<AppConfig | null>(null);

/**
 * Loads GET /api/config before anything else renders. The UI therefore hard-codes no currency, status list, sort option,
 * payment scenario, page size or quantity limit: the backend is the single source of truth for all of them.
 */
export function ConfigProvider({ children }: { children: ReactNode }) {
  const query = useQuery({ queryKey: ['app-config'], queryFn: configApi.get, staleTime: Infinity });

  if (query.isPending) return <PageLoader label="Connecting to the OrderFlow server…" />;
  if (query.isError) return <ConnectionProblem error={query.error} onRetry={() => void query.refetch()} />;

  configureFormat(query.data);          // idempotent; must happen before children format any money or date
  return <ConfigContext.Provider value={query.data}>{children}</ConfigContext.Provider>;
}

export function useConfig(): AppConfig {
  const ctx = useContext(ConfigContext);
  if (!ctx) throw new Error('useConfig must be used inside ConfigProvider');
  return ctx;
}

/** First-run diagnostic screen: the single most common problem is "backend not running / wrong URL / CORS". */
function ConnectionProblem({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const err = normalizeError(error);
  return (
    <div role="alert" className="mx-auto max-w-xl px-4 py-20">
      <h1>Can’t reach the OrderFlow server</h1>
      <p className="mt-2 text-ink-soft">{err.message}</p>
      <div className="mt-5 rounded-lg border border-line bg-paper-raised p-4 text-sm">
        <p>The app is trying to reach <code className="rounded bg-paper-sunk px-1">{API_BASE_URL}</code></p>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-ink-soft">
          <li>Is the Spring Boot backend running? (<code>mvn spring-boot:run</code> in <code>backend/</code>)</li>
          <li>Is PostgreSQL running, and do the database and user from the backend README exist?</li>
          <li>Is the URL right? It comes from <code>VITE_API_BASE_URL</code> in <code>frontend/.env.local</code>; restart <code>npm run dev</code> after changing it.</li>
          <li>Browser console shows a CORS error? Add this page’s origin to <code>CORS_ALLOWED_ORIGINS</code> on the backend.</li>
        </ul>
      </div>
      <Button className="mt-5" onClick={onRetry}>Try again</Button>
    </div>
  );
}
