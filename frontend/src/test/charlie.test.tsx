import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Charlie } from '@/components/charlie/Charlie';
import { charlieBus, charliePrefs, expressivePlan, speakable, takeGreeting, HIDE_LINE, SHOW_LINE } from '@/lib/charlie';
import { api, ApiError } from '@/lib/api';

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

const REPLY = 'La salle TP DevOps B2 est libre demain de 10:30 à 12:30. **Confirmez** pour la réserver !';

/** A speech engine we can inspect: it records what was said, with the prosody used. */
function stubSpeech() {
  const said: { text: string; rate: number; pitch: number; lang: string }[] = [];
  const synth = {
    speak: (utterance: { text: string; rate: number; pitch: number; lang: string; onend?: () => void }) => {
      said.push({ text: utterance.text, rate: utterance.rate, pitch: utterance.pitch, lang: utterance.lang });
      utterance.onend?.();
    },
    cancel: vi.fn(),
    getVoices: () => [{ name: 'Amélie', lang: 'fr-FR' }],
    speaking: false,
    pending: false,
  };
  vi.stubGlobal('speechSynthesis', synth);
  vi.stubGlobal('SpeechSynthesisUtterance', class {
    text: string;
    lang = '';
    rate = 1;
    pitch = 1;
    volume = 1;
    onend?: () => void;
    onerror?: () => void;
    constructor(text: string) { this.text = text; }
  });
  return { said, synth };
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  charliePrefs.set({ enabled: true, voice: false });
  takeGreeting(); // a previous test may have switched the avatar off
  vi.mocked(api.assistantStatus).mockResolvedValue({ configured: true, model: 'openai/gpt-oss-120b', provider: 'Groq' });
  vi.mocked(api.assistantChat).mockResolvedValue({
    reply: REPLY,
    tools: [{ tool: 'check_availability', label: 'Disponibilités vérifiées' }],
    model: 'openai/gpt-oss-120b',
    latencyMs: 420,
    action: null,
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function openPanelAndAsk(question = 'Quelle salle libre demain ?') {
  render(<Charlie />);
  await userEvent.click(screen.getByRole('button', { name: /Ouvrir l’assistant Charlie/i }));
  await userEvent.type(screen.getByLabelText('Votre question'), question);
  await userEvent.click(screen.getByRole('button', { name: /Envoyer/i }));
}

describe('charlie, le compagnon', () => {
  it('reste discret jusqu’au clic, puis ouvre la conversation de l’assistant', async () => {
    render(<Charlie />);
    expect(screen.queryByLabelText('Assistant Charlie')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /Ouvrir l’assistant Charlie/i }));

    expect(await screen.findByLabelText('Assistant Charlie')).toBeInTheDocument();
    expect(screen.getByLabelText('Votre question')).toBeInTheDocument();
    expect(screen.getByText('Charlie')).toBeInTheDocument();
  });

  it('se cache et reste caché après un rechargement', async () => {
    const first = render(<Charlie />);
    await userEvent.click(screen.getByRole('button', { name: /Cacher Charlie/i }));

    expect(screen.queryByRole('button', { name: /Ouvrir l’assistant Charlie/i })).not.toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem('sc_charlie_v1') ?? '{}').enabled).toBe(false);

    first.unmount();
    render(<Charlie />);
    expect(screen.queryByRole('button', { name: /Ouvrir l’assistant Charlie/i })).not.toBeInTheDocument();
  });

  it('a la voix active par défaut', async () => {
    localStorage.clear();
    vi.resetModules();
    const fresh = await import('@/lib/charlie');
    expect(fresh.charliePrefs.get().voice).toBe(true);
  });

  it('lit la réponse à voix haute avec une intonation variée', async () => {
    const { said } = stubSpeech();
    charliePrefs.set({ enabled: true, voice: true });

    await openPanelAndAsk();

    await waitFor(() => expect(said.length).toBeGreaterThan(0));
    const spoken = said.map((segment) => segment.text).join(' ');
    expect(said[0].lang).toBe('fr-FR');
    expect(spoken).toContain('salle TP DevOps B2');
    expect(spoken).not.toContain('**');
    // Several segments: the reply is delivered as a little performance, not one flat read.
    await waitFor(() => expect(said.length).toBeGreaterThanOrEqual(2));
    const rates = new Set(said.map((segment) => segment.rate));
    const pitches = new Set(said.map((segment) => segment.pitch));
    expect(rates.size).toBeGreaterThan(1);
    expect(pitches.size).toBeGreaterThan(1);
  });

  it('ne parle pas quand la voix est coupée', async () => {
    const { said } = stubSpeech();
    charliePrefs.set({ enabled: true, voice: false });

    await openPanelAndAsk();

    await waitFor(() => expect(screen.getByText(/libre demain de 10:30/)).toBeInTheDocument());
    expect(said).toHaveLength(0);
  });

  it('coupe la voix quand on la met en sourdine', async () => {
    const { synth } = stubSpeech();
    charliePrefs.set({ enabled: true, voice: true });
    render(<Charlie />);

    await userEvent.click(screen.getByRole('button', { name: /Couper la voix de Charlie/i }));

    expect(charliePrefs.get().voice).toBe(false);
    expect(synth.cancel).toHaveBeenCalled();
  });

  it('ne lit jamais une erreur à voix haute', async () => {
    const { said } = stubSpeech();
    charliePrefs.set({ enabled: true, voice: true });
    vi.mocked(api.assistantChat).mockRejectedValue(new ApiError(503, 'Le service est indisponible.'));

    await openPanelAndAsk();

    expect(await screen.findByRole('alert')).toHaveTextContent(/indisponible/i);
    expect(said).toHaveLength(0);
  });

  it('dit un petit mot en partant, puis disparaît', async () => {
    const { said } = stubSpeech();
    charliePrefs.set({ enabled: true, voice: true });
    render(<Charlie />);

    await userEvent.click(screen.getByRole('button', { name: /Cacher Charlie/i }));

    await waitFor(() => expect(charliePrefs.get().enabled).toBe(false));
    expect(said.map((segment) => segment.text).join(' ')).toBe(HIDE_LINE);
    expect(HIDE_LINE.length).toBeLessThan(60);
    expect(screen.queryByRole('button', { name: /Ouvrir l’assistant Charlie/i })).not.toBeInTheDocument();
  });

  it('disparaît sans un mot quand la voix est coupée', async () => {
    const { said } = stubSpeech();
    charliePrefs.set({ enabled: true, voice: false });
    render(<Charlie />);

    await userEvent.click(screen.getByRole('button', { name: /Cacher Charlie/i }));

    expect(charliePrefs.get().enabled).toBe(false);
    expect(said).toHaveLength(0);
  });

  it('dit bonjour en revenant', async () => {
    const { said } = stubSpeech();
    charliePrefs.set({ enabled: true, voice: true });
    render(<Charlie />);
    await userEvent.click(screen.getByRole('button', { name: /Cacher Charlie/i }));
    await waitFor(() => expect(charliePrefs.get().enabled).toBe(false));
    said.length = 0;

    charliePrefs.set({ enabled: true });

    await waitFor(() => expect(said.map((segment) => segment.text).join(' ')).toBe(SHOW_LINE));
    expect(SHOW_LINE.length).toBeLessThan(60);
  });

  it('réagit à ce qui se passe dans l’application', async () => {
    render(<Charlie />);
    charlieBus.emit({ mood: 'happy', message: 'Réservation enregistrée.' });

    expect(await screen.findByRole('status')).toHaveTextContent('Réservation enregistrée.');
  });
});

describe('la partition de la voix', () => {
  it('découpe en phrases et varie le rythme et la hauteur', () => {
    const plan = expressivePlan('Voici les salles. La salle B2 est libre ! Vous voulez réserver ?');
    expect(plan).toHaveLength(3);
    expect(plan[0].text).toBe('Voici les salles.');
    expect(plan[1].rate).toBeGreaterThan(plan[0].rate);
    expect(plan[2].rate).toBeLessThan(plan[1].rate);
    expect(new Set(plan.map((segment) => segment.pitch)).size).toBeGreaterThan(1);
    // A punchline gets a beat after it.
    expect(plan[0].pauseAfter).toBeGreaterThanOrEqual(280);
  });

  it('marque une respiration avant une énumération', () => {
    const plan = expressivePlan('Trois salles sont libres : B1, B2 et la salle TP.');
    expect(plan.length).toBe(2);
    expect(plan[0].text.endsWith(':')).toBe(true);
    expect(plan[0].pauseAfter).toBeGreaterThan(200);
  });

  it('nettoie le Markdown avant de parler', () => {
    expect(speakable('**Salle B2** : libre, créneau `10:30-12:30`\n- confirmation')).toBe(
      'Salle B2 : libre, créneau 10:30-12:30 confirmation',
    );
  });

  it('ne produit rien pour un texte vide', () => {
    expect(expressivePlan('   ')).toHaveLength(0);
  });
});
