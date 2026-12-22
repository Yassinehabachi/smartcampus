export interface Room { id: number; name: string; capacity: number }
export interface Reservation { id: number; roomId: number; reservedBy: string; date: string; timeSlot: string }
export interface Session { token: string; username: string; role: string }

export interface AssistantTool { tool: string; label: string }
export interface AssistantTurn { role: 'user' | 'assistant'; content: string }

/** A proposal prepared by the assistant: nothing is written until the user confirms. */
export interface AssistantAction {
  id: string;
  type: 'reservation_create' | 'reservation_cancel';
  roomId: number;
  roomName: string;
  date: string;
  timeSlot: string;
  summary: string;
  expiresAt: string;
}

export interface AssistantAnswer {
  reply: string;
  tools: AssistantTool[];
  model: string;
  latencyMs: number;
  action: AssistantAction | null;
}

export interface AssistantActionResult {
  type: string;
  status: string;
  roomId: number;
  roomName: string;
  date: string;
  timeSlot: string;
  message: string;
}

export interface AssistantStatus { configured: boolean; model: string; provider: string }

export const SLOTS = ['08:30-10:30', '10:30-12:30', '14:30-16:30', '16:30-18:30'];
const KEY = 'sc_session';

export const getSession = (): Session | null => {
  try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; }
};
export const setSession = (s: Session | null) =>
  s ? localStorage.setItem(KEY, JSON.stringify(s)) : localStorage.removeItem(KEY);

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const session = getSession();
  const res = await fetch(path, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(session ? { Authorization: `Bearer ${session.token}` } : {}),
    },
  });
  if (res.status === 401 && session && !path.includes('/auth/')) {
    setSession(null);
    window.location.href = '/login';
  }
  if (!res.ok) {
    let msg = res.statusText;
    try { msg = (await res.json()).message || msg; } catch { /* empty body */ }
    throw new ApiError(res.status, msg);
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

export const api = {
  login: (username: string, password: string) =>
    request<Session>('/api/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) }),
  rooms: () => request<Room[]>('/api/rooms'),
  addRoom: (r: Omit<Room, 'id'>) => request<Room>('/api/rooms', { method: 'POST', body: JSON.stringify(r) }),
  deleteRoom: (id: number) => request<void>(`/api/rooms/${id}`, { method: 'DELETE' }),
  reservations: () => request<Reservation[]>('/api/reservations'),
  reserve: (r: Omit<Reservation, 'id'>) =>
    request<Reservation>('/api/reservations', { method: 'POST', body: JSON.stringify(r) }),
  cancel: (id: number) => request<void>(`/api/reservations/${id}`, { method: 'DELETE' }),
  assistantStatus: () => request<AssistantStatus>('/api/assistant/status'),
  assistantChat: (message: string, history: AssistantTurn[]) =>
    request<AssistantAnswer>('/api/assistant/chat', {
      method: 'POST',
      body: JSON.stringify({ message, history }),
    }),
  // The only write path of the assistant: the user clicked Confirmer.
  assistantConfirm: (actionId: string) =>
    request<AssistantActionResult>(`/api/assistant/actions/${encodeURIComponent(actionId)}/confirm`, {
      method: 'POST',
    }),
  assistantDiscard: (actionId: string) =>
    request<void>(`/api/assistant/actions/${encodeURIComponent(actionId)}`, { method: 'DELETE' }),
};
