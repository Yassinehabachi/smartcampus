import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import System from '@/pages/System';
import { api, type SystemStatus } from '@/lib/api';
import { perfStore } from '@/lib/perf';
import { charliePrefs } from '@/lib/charlie';

vi.mock('@/lib/api', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api')>('@/lib/api');
  return { ...actual, api: { systemStatus: vi.fn() } };
});

const healthy: SystemStatus = {
  api: { status: 'UP', uptimeSeconds: 3725, javaVersion: '17.0.21', profiles: ['prod'] },
  database: { status: 'UP', latencyMs: 4, product: 'H2 2.2.224', detail: null },
  build: { version: '0.0.1-SNAPSHOT', artifact: 'smartcampus', time: '2026-12-23T00:30:00Z', commit: 'aa6c59d1f2' },
  assistant: { configured: true, model: 'openai/gpt-oss-120b' },
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><System /></QueryClientProvider>);
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  charliePrefs.set({ enabled: true, voice: false });
  perfStore.reset();
  vi.mocked(api.systemStatus).mockResolvedValue(healthy);
});

describe('page système', () => {
  it('montre l’API, la base, le build et l’assistant', async () => {
    renderPage();

    expect(await screen.findByText(/Tout est opérationnel/i)).toBeInTheDocument();
    expect(await screen.findByText('0.0.1-SNAPSHOT')).toBeInTheDocument();
    expect(screen.getByText('aa6c59d')).toBeInTheDocument();
    expect(screen.getByText(/Requête de contrôle : 4 ms/)).toBeInTheDocument();
    expect(screen.getByText('H2 2.2.224')).toBeInTheDocument();
    expect(screen.getByText('openai/gpt-oss-120b')).toBeInTheDocument();
    expect(screen.getByText(/En ligne depuis 1 h 02/)).toBeInTheDocument();
  });

  it('signale un service dégradé quand la base ne répond plus', async () => {
    vi.mocked(api.systemStatus).mockResolvedValue({
      ...healthy,
      database: { status: 'DOWN', latencyMs: 3000, product: 'inconnu', detail: 'SQLTransientConnectionException' },
    });

    renderPage();

    expect(await screen.findByText(/Service dégradé/i)).toBeInTheDocument();
    expect(screen.getAllByText('DOWN').length).toBeGreaterThan(0);
  });

  it('affiche la latence réelle des appels de la session', async () => {
    perfStore.record('/api/rooms', 12, true);
    perfStore.record('/api/reservations', 48, true);
    perfStore.record('/api/assistant/chat', 940, false);

    renderPage();

    expect(await screen.findByText('/api/assistant/chat')).toBeInTheDocument();
    // 48 ms is both the p50 and the last /api/reservations call: two places, one number.
    expect(screen.getAllByText('48 ms').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('940 ms').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('3').length).toBeGreaterThanOrEqual(1);
  });

  it('permet de réafficher Charlie depuis la page système', async () => {
    charliePrefs.set({ enabled: false });
    renderPage();

    await userEvent.click(await screen.findByRole('button', { name: /Afficher Charlie/i }));

    expect(charliePrefs.get().enabled).toBe(true);
    expect(await screen.findByRole('button', { name: /Charlie est affiché/i })).toBeInTheDocument();
  });
});
