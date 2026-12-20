import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { appConfig } from './config';
import { createKubeDataSource } from './kubeDataSource';
import { createMockDataSource } from './mockDataSource';
import type { DataSourceKind, LiveMode, TektonDataSource } from './types';

interface DataSourceContextValue {
  source: TektonDataSource;
  kind: DataSourceKind;
  setKind: (k: DataSourceKind) => void;
  liveMode: LiveMode;
  /** True while a push channel (watch/SSE) is healthy; hooks then disable polling. */
  pushActive: boolean;
}

const DataSourceContext = createContext<DataSourceContextValue | null>(null);

// Non-sensitive UI preference only (never tokens).
const STORAGE_KEY = 'tekton-vibe.data-source';

function readInitialKind(): DataSourceKind {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    if (v === 'mock' || v === 'kube') return v;
  } catch {
    /* storage unavailable */
  }
  return appConfig.defaultDataSource;
}

export function DataSourceProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [kind, setKindState] = useState<DataSourceKind>(readInitialKind);
  const [pushActive, setPushActive] = useState(false);
  const source = useMemo(() => (kind === 'mock' ? createMockDataSource() : createKubeDataSource()), [kind]);

  const setKind = useCallback(
    (k: DataSourceKind) => {
      setKindState(k);
      try {
        localStorage.setItem(STORAGE_KEY, k);
      } catch {
        /* ignore */
      }
      queryClient.removeQueries();
    },
    [queryClient],
  );

  // Push channel → cache invalidation (throttled per resource).
  useEffect(() => {
    if (appConfig.liveMode !== 'watch' || !source.subscribe) {
      setPushActive(false);
      return;
    }
    const pending = new Set<string>();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const flush = () => {
      timer = undefined;
      for (const r of pending) void queryClient.invalidateQueries({ queryKey: [kind, r] });
      pending.clear();
    };
    setPushActive(true);
    const unsubscribe = source.subscribe(
      (change) => {
        setPushActive(true);
        pending.add(change.resource);
        if (change.resource === 'taskruns') pending.add('logs');
        timer ??= setTimeout(flush, 750);
      },
      () => setPushActive(false), // degrade to polling on stream errors
    );
    return () => {
      unsubscribe();
      if (timer) clearTimeout(timer);
    };
  }, [source, kind, queryClient]);

  const value = useMemo(
    () => ({ source, kind, setKind, liveMode: appConfig.liveMode, pushActive }),
    [source, kind, setKind, pushActive],
  );
  return <DataSourceContext.Provider value={value}>{children}</DataSourceContext.Provider>;
}

export function useDataSource(): DataSourceContextValue {
  const ctx = useContext(DataSourceContext);
  if (!ctx) throw new Error('useDataSource must be used within <DataSourceProvider>');
  return ctx;
}
