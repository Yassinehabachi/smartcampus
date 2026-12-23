import { useSyncExternalStore } from 'react';

/**
 * Charlie: the little companion that lives in the corner of the app.
 *
 * This module owns everything that is not drawing: the saved preferences (so a hidden Charlie
 * stays hidden after a reload), the small event bus pages use to make him react, and the
 * browser's own speech synthesis (free, no key, no account, nothing leaves the machine).
 */
export type CharlieMood = 'idle' | 'listening' | 'thinking' | 'speaking' | 'happy' | 'error';

export interface CharliePrefs {
  /** The avatar is on screen. */
  enabled: boolean;
  /** Read the assistant's replies out loud. Off by default. */
  voice: boolean;
}

export interface CharlieEvent {
  mood: CharlieMood;
  /** Short text for the bubble, already written for a human. */
  message?: string;
}

const PREFS_KEY = 'sc_charlie_v1';
const DEFAULT_PREFS: CharliePrefs = { enabled: true, voice: false };
const listeners = new Set<() => void>();
let prefs: CharliePrefs = load();

function load(): CharliePrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw) as Partial<CharliePrefs>;
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : DEFAULT_PREFS.enabled,
      voice: typeof parsed.voice === 'boolean' ? parsed.voice : DEFAULT_PREFS.voice,
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

function save(next: CharliePrefs) {
  prefs = next;
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(next)); } catch { /* private mode */ }
  listeners.forEach((listener) => listener());
}

export const charliePrefs = {
  get: () => prefs,
  set(patch: Partial<CharliePrefs>) {
    save({ ...prefs, ...patch });
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
};

export function useCharliePrefs(): CharliePrefs {
  return useSyncExternalStore(charliePrefs.subscribe, charliePrefs.get, charliePrefs.get);
}

/* ------------------------------------------------------------------ reactions */

const events = new Set<(event: CharlieEvent) => void>();

/**
 * Let a page tell Charlie what just happened ("réservation enregistrée").
 * He answers with a mood and, if the panel is closed, a short bubble.
 */
export const charlieBus = {
  emit(event: CharlieEvent) {
    events.forEach((listener) => listener(event));
  },
  subscribe(listener: (event: CharlieEvent) => void) {
    events.add(listener);
    return () => { events.delete(listener); };
  },
};

/* ------------------------------------------------------------------ voice */

export function speechAvailable(): boolean {
  return typeof window !== 'undefined'
    && 'speechSynthesis' in window
    && typeof SpeechSynthesisUtterance !== 'undefined';
}

/** French voice when the browser has one, otherwise the default voice. */
function pickVoice(): SpeechSynthesisVoice | null {
  if (!speechAvailable()) return null;
  const voices = window.speechSynthesis.getVoices();
  if (voices.length === 0) return null;
  return voices.find((voice) => voice.lang?.toLowerCase().startsWith('fr')) ?? null;
}

/** The assistant answers in Markdown; reading the markers out loud sounds broken. */
export function speakable(text: string): string {
  return text
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\*\*|__|\*|_/g, '')
    .replace(/^[-•]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Speak one reply. Returns a stop function; calling it cancels the utterance.
 * Nothing is downloaded and no audio is uploaded: this is the browser's own engine.
 */
export function speak(text: string, onDone?: () => void): () => void {
  const clean = speakable(text);
  if (!speechAvailable() || clean === '') {
    onDone?.();
    return () => {};
  }
  const synth = window.speechSynthesis;
  synth.cancel();
  const utterance = new SpeechSynthesisUtterance(clean);
  const voice = pickVoice();
  if (voice) utterance.voice = voice;
  utterance.lang = voice?.lang ?? 'fr-FR';
  utterance.rate = 1.03;
  utterance.pitch = 1.05;
  utterance.onend = () => onDone?.();
  utterance.onerror = () => onDone?.();
  synth.speak(utterance);
  return () => {
    if (synth.speaking) synth.cancel();
  };
}

export function stopSpeaking() {
  if (speechAvailable()) window.speechSynthesis.cancel();
}
