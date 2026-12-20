import React from 'react';
import ReactDOM from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DataSourceProvider } from '@/api/DataSourceProvider';
import { loadRuntimeConfig } from '@/api/config';
import { App } from './App';
import './index.css';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

const rootElement = document.getElementById('root');
if (rootElement) {
  void loadRuntimeConfig().finally(() => {
    ReactDOM.createRoot(rootElement).render(
      <React.StrictMode>
        <QueryClientProvider client={queryClient}>
          <DataSourceProvider>
            <App />
          </DataSourceProvider>
        </QueryClientProvider>
      </React.StrictMode>
    );
  });
}
