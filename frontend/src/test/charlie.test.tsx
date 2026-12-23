import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Charlie } from '@/components/charlie/Charlie';
import { charlieBus, charliePrefs, speakable } from '@/lib/charlie';
import { api } from '@/lib/api';

vi.mock('@/lib/api', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api')>('@/lib/api');
  return {
    ...actual,
    api: {
      assistantStatus: vi.fn(),
      assistantChat: vi.fn(),
      assistantConfirm: vi.fn(),
      assistantDiscard: vi.fn(),
    },
  };
});

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  charliePrefs.set({ enabled: true, voice: false });
  vi.mocked(api.assistantStatus).mockResolvedValue({ configured: true, model: 'openai/gpt-oss-120b', provider: 'Groq' });
  vi.mocked(api.assistantChat).mockResolvedValue({
    reply: 'La salle TP DevOps B2 est libre demain de 10:30 à 12:30.',
    tools: [{ tool: 'check_availability', label: 'Disponibilités vérifiées' }],
    model: 'openai/gpt-oss-120b',
    latencyMs: 420,
    action: null,
  });
});

describe('charlie, le compagnon', () => {
  it('reste discret jusqu’au clic, puis ouvre la conversation de l’assistant', async () => {
    render(<Charlie />);
    const avatar = screen.getByRole('button', { name: /Ouvrir l’assistant Charlie/i });
    expect(screen.queryByLabelText('Assistant Charlie')).not.toBeInTheDocument();

    await userEvent.click(avatar);

    expect(await screen.findByLabelText('Assistant Charlie')).toBeInTheDocument();
    expect(screen.getByLabelText('Votre question')).toBeInTheDocument();
    expect(screen.getByText('Charlie')).toBeInTheDocument();
    expect(screen.getByText(/openai\/gpt-oss-120b/)).toBeInTheDocument();
  });

  it('se cache et reste caché après un rechargement', async () => {
    const first = render(<Charlie />);
    await userEvent.click(screen.getByRole('button', { name: /Cacher Charlie/i }));

    expect(screen.queryByRole('button', { name: /Ouvrir l’assistant Charlie/i })).not.toBeInTheDocument();
    expect(charliePrefs.get().enabled).toBe(false);
    expect(JSON.parse(localStorage.getItem('sc_charlie_v1') ?? '{}').enabled).toBe(false);

    first.unmount();
    render(<Charlie />);
    expect(screen.queryByRole('button', { name: /Ouvrir l’assistant Charlie/i })).not.toBeInTheDocument();
  });

  it('garde la voix éteinte par défaut et retient l’activation', async () => {
    render(<Charlie />);
    expect(charliePrefs.get().voice).toBe(false);

    await userEvent.click(screen.getByRole('button', { name: /Activer la voix de Charlie/i }));

    expect(charliePrefs.get().voice).toBe(true);
    expect(screen.getByRole('button', { name: /Couper la voix de Charlie/i })).toHaveAttribute('aria-pressed', 'true');
  });

  it('réagit à ce qui se passe dans l’application', async () => {
    render(<Charlie />);
    charlieBus.emit({ mood: 'happy', message: 'Réservation enregistrée.' });

    expect(await screen.findByRole('status')).toHaveTextContent('Réservation enregistrée.');
  });

  it('nettoie le Markdown avant de parler', () => {
    expect(speakable('**Salle B2** : libre, créneau `10:30-12:30`\n- confirmation')).toBe(
      'Salle B2 : libre, créneau 10:30-12:30 confirmation',
    );
  });

  it('parle la réponse quand la voix est active', async () => {
    const spoken: string[] = [];
    const fake = {
      speak: (utterance: { text: string; onend?: () => void }) => { spoken.push(utterance.text); utterance.onend?.(); },
      cancel: vi.fn(),
      getVoices: () => [{ lang: 'fr-FR', name: 'Test' }],
      speaking: false,
    };
    vi.stubGlobal('speechSynthesis', fake);
    vi.stubGlobal('SpeechSynthesisUtterance', class {
      text: string;
      lang = '';
      rate = 1;
      pitch = 1;
      onend?: () => void;
      onerror?: () => void;
      constructor(text: string) { this.text = text; }
    });
    charliePrefs.set({ enabled: true, voice: true });

    render(<Charlie />);
    await userEvent.click(screen.getByRole('button', { name: /Ouvrir l’assistant Charlie/i }));
    await userEvent.type(screen.getByLabelText('Votre question'), 'Quelle salle libre demain ?');
    await userEvent.click(screen.getByRole('button', { name: /Envoyer/i }));

    await waitFor(() => expect(spoken.some((text) => text.includes('TP DevOps B2'))).toBe(true));
    // Markdown markers are stripped before anything is read out loud.
    expect(spoken[0]).not.toContain('**');
    vi.unstubAllGlobals();
  });
});
