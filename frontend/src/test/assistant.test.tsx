import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Assistant from '@/pages/Assistant';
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

const action = {
  id: 'action-1',
  type: 'reservation_create' as const,
  roomId: 2,
  roomName: 'Salle TP DevOps B2',
  date: '2030-03-12',
  timeSlot: '10:30-12:30',
  summary: 'Réserver « Salle TP DevOps B2 » le mardi 12 mars 2030, de 10:30 à 12:30',
  expiresAt: '2030-01-01T00:00:00Z',
};

function reply(overrides: Record<string, unknown> = {}) {
  return {
    reply: 'La salle TP DevOps B2 est libre sur ce créneau.',
    tools: [{ tool: 'check_availability', label: 'Disponibilités vérifiées' }],
    model: 'openai/gpt-oss-120b',
    latencyMs: 800,
    action: null,
    ...overrides,
  };
}

async function ask(question: string) {
  render(<Assistant />);
  const input = await screen.findByLabelText('Votre question');
  await userEvent.type(input, question);
  await userEvent.click(screen.getByRole('button', { name: /Envoyer/i }));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.assistantStatus).mockResolvedValue({
    configured: true,
    model: 'openai/gpt-oss-120b',
    provider: 'Groq',
  });
  vi.mocked(api.assistantChat).mockResolvedValue(reply());
});

describe('assistant page', () => {
  it('affiche le modèle et les suggestions de départ', async () => {
    render(<Assistant />);
    expect(await screen.findByText(/openai\/gpt-oss-120b/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Quelles salles sont libres demain/i })).toBeInTheDocument();
  });

  it('envoie une question et affiche la réponse avec les outils consultés', async () => {
    await ask('Quelles salles sont libres demain ?');

    expect(api.assistantChat).toHaveBeenCalledWith('Quelles salles sont libres demain ?', []);
    expect(await screen.findByText(/est libre sur ce créneau/i)).toBeInTheDocument();
    expect(screen.getByText('Disponibilités vérifiées')).toBeInTheDocument();
  });

  it('affiche une proposition et la confirme', async () => {
    vi.mocked(api.assistantChat).mockResolvedValue(reply({
      reply: 'Confirmez la proposition pour enregistrer la réservation.',
      tools: [{ tool: 'prepare_reservation', label: 'Proposition de réservation préparée' }],
      action,
    }));
    vi.mocked(api.assistantConfirm).mockResolvedValue({
      type: 'reservation_create',
      status: 'confirmed',
      roomId: 2,
      roomName: 'Salle TP DevOps B2',
      date: '2030-03-12',
      timeSlot: '10:30-12:30',
      message: 'Réservation confirmée : « Salle TP DevOps B2 » le mardi 12 mars 2030, de 10:30 à 12:30.',
    });

    await ask('Réserve la salle TP DevOps demain de 10h30 à 12h30');

    expect(await screen.findByText(/Réserver « Salle TP DevOps B2 »/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Confirmer/i }));

    expect(api.assistantConfirm).toHaveBeenCalledWith('action-1');
    expect(await screen.findByRole('status')).toHaveTextContent(/Réservation confirmée/i);
    expect(screen.queryByRole('button', { name: /Confirmer/i })).not.toBeInTheDocument();
  });

  it('abandonne une proposition sans rien enregistrer', async () => {
    vi.mocked(api.assistantChat).mockResolvedValue(reply({ reply: 'Proposition prête.', action }));
    vi.mocked(api.assistantDiscard).mockResolvedValue(undefined);

    await ask('Réserve la salle TP DevOps');

    await screen.findByText(/Réserver « Salle TP DevOps B2 »/);
    await userEvent.click(screen.getByRole('button', { name: /Annuler/i }));

    expect(api.assistantDiscard).toHaveBeenCalledWith('action-1');
    expect(await screen.findByRole('status')).toHaveTextContent(/Proposition annulée/i);
    expect(api.assistantConfirm).not.toHaveBeenCalled();
  });

  it('affiche le conflit quand le créneau a été pris entre-temps', async () => {
    vi.mocked(api.assistantChat).mockResolvedValue(reply({ reply: 'Proposition prête.', action }));
    vi.mocked(api.assistantConfirm).mockRejectedValue(
      new ApiError(409, 'Ce créneau est déjà réservé pour cette salle.'),
    );

    await ask('Réserve la salle TP DevOps');

    await screen.findByText(/Réserver « Salle TP DevOps B2 »/);
    await userEvent.click(screen.getByRole('button', { name: /Confirmer/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/déjà réservé/i);
  });


  it("rend la réponse du modèle en Markdown et jamais les astérisques", async () => {
    vi.mocked(api.assistantChat).mockResolvedValue(reply({
      reply:
        'Annulation confirmée : **Salle TP DevOps B2**, le **23 décembre 2026**, créneau *10h30* (`10:30-12:30`).\n'
        + '- réservation supprimée\n- aucune autre réservation demain',
      tools: [{ tool: 'prepare_cancellation', label: 'Annulation préparée' }],
    }));

    await ask('Annule ma réservation de demain à 10h30');

    expect((await screen.findByText('Salle TP DevOps B2')).tagName).toBe('STRONG');
    expect(screen.getByText('23 décembre 2026').tagName).toBe('STRONG');
    expect(screen.getByText('10h30').tagName).toBe('EM');
    expect(screen.getByText('10:30-12:30').tagName).toBe('CODE');
    const items = screen.getAllByRole('listitem').map((item) => item.textContent);
    expect(items).toContain('réservation supprimée');
    expect(items).toContain('aucune autre réservation demain');
    expect(document.body.textContent).not.toContain('**');
    expect(document.body.textContent).not.toContain('*10h30*');
  });

  it('supprime un marqueur gras non fermé au lieu de l\'afficher', async () => {
    vi.mocked(api.assistantChat).mockResolvedValue(reply({ reply: 'La salle **TP DevOps B2 est libre demain.' }));

    await ask('La salle TP DevOps est-elle libre ?');

    expect(await screen.findByText('La salle TP DevOps B2 est libre demain.')).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('**');
  });

  it("prévient quand aucune clé API n'est configurée", async () => {
    vi.mocked(api.assistantStatus).mockResolvedValue({ configured: false, model: '', provider: '' });
    render(<Assistant />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/ASSISTANT_LLM_API_KEY/);
  });
});
