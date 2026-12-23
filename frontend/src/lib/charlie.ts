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
  /** Read the assistant's replies out loud. On by default. */
  voice: boolean;
}

export interface CharlieEvent {
  mood: CharlieMood;
  /** Short text for the bubble, already written for a human. */
  message?: string;
}

const PREFS_KEY = 'sc_charlie_v1';

/** The little lines Charlie says when she leaves and comes back. Short on purpose. */
export const HIDE_LINE = 'Bon, je me cache. À tout à l’heure !';
export const SHOW_LINE = 'Me revoilà ! Tu m’as manqué.';
export const VOICE_ON_LINE = 'Ça y est, j’ai une voix !';

let pendingGreeting = false;
/** Called when the avatar is switched back on, so it can say hello once on mount. */
export function takeGreeting(): boolean {
  const value = pendingGreeting;
  pendingGreeting = false;
  return value;
}
const DEFAULT_PREFS: CharliePrefs = { enabled: true, voice: true };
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
    // Switching the avatar back on schedules a greeting, whoever flipped the switch.
    if (patch.enabled === true && !prefs.enabled) pendingGreeting = true;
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

/** French voices, the liveliest first. The browser decides what it has installed. */
const VOICE_ORDER = ['amelie', 'audrey', 'denise', 'hortense', 'google français', 'microsoft denise', 'thomas', 'french', 'français'];

function pickVoice(): SpeechSynthesisVoice | null {
  if (!speechAvailable()) return null;
  const voices = window.speechSynthesis.getVoices();
  if (voices.length === 0) return null;
  const french = voices.filter((voice) => (voice.lang || '').toLowerCase().startsWith('fr'));
  const pool = french.length > 0 ? french : voices;
  for (const wanted of VOICE_ORDER) {
    const found = pool.find((voice) => `${voice.name} ${voice.lang}`.toLowerCase().includes(wanted));
    if (found) return found;
  }
  return pool[0] ?? null;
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

export interface VoiceSegment {
  text: string;
  rate: number;
  pitch: number;
  /** Silence after this segment, in ms. This is where the comedy lives. */
  pauseAfter: number;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Long sentences are hard to deliver with any timing; break them at the natural joins. */
function splitSentences(text: string): string[] {
  // A colon ends a clause too: "Trois salles libres :" then the list, with a beat between.
  const rough = text
    .split(/(?<=[.!?…:])\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
  const out: string[] = [];
  for (const sentence of rough) {
    if (sentence.length <= 110) {
      out.push(sentence);
      continue;
    }
    const parts = sentence.split(/(?<=[,;:])\s+/);
    let buffer = '';
    for (const part of parts) {
      if ((buffer + ' ' + part).trim().length > 110 && buffer !== '') {
        out.push(buffer.trim());
        buffer = part;
      } else {
        buffer = `${buffer} ${part}`.trim();
      }
    }
    if (buffer.trim() !== '') out.push(buffer.trim());
  }
  return out;
}

/**
 * Turns a reply into a little performance: varied pace and pitch per sentence, a beat before a
 * punchline, a lift on a question, a shorter breath after an exclamation.
 *
 * Pure on purpose: the timing decisions are unit-tested without any audio.
 */
export function expressivePlan(text: string): VoiceSegment[] {
  const clean = speakable(text);
  if (clean === '') return [];
  const sentences = splitSentences(clean);

  return sentences.map((sentence, index) => {
    let rate = 1.05;
    let pitch = 1.08;
    let pauseAfter = 170;

    const end = sentence.slice(-1);
    if (end === '!') { rate = 1.12; pitch = 1.2; pauseAfter = 130; }
    else if (end === '?') { rate = 1.03; pitch = 1.18; pauseAfter = 210; }
    else if (end === ':') { rate = 1.0; pitch = 1.06; pauseAfter = 280; }

    // A very short sentence is a punchline: say it a touch faster, then let it land.
    if (sentence.length <= 26) { rate += 0.04; pitch += 0.05; pauseAfter = Math.max(pauseAfter, 280); }
    // Long explanations get a calmer voice so the short ones can stand out.
    if (sentence.length > 110) { rate = 0.98; pitch = 0.99; pauseAfter = 150; }
    // Never let two neighbours sit on the same note.
    if (index % 2 === 1) pitch += 0.04;
    if (index % 3 === 2) rate += 0.02;

    return {
      text: sentence,
      rate: Number(clamp(rate, 0.9, 1.18).toFixed(2)),
      pitch: Number(clamp(pitch, 0.9, 1.35).toFixed(2)),
      pauseAfter,
    };
  });
}

export interface PerformOptions {
  onStart?: () => void;
  onDone?: () => void;
}

/**
 * Play a reply as a short performance. Returns a stop function.
 *
 * Nothing is downloaded and no audio is uploaded: this is the browser's own engine, one
 * utterance per segment so the pace can change between them.
 */
export function perform(text: string, options: PerformOptions = {}): () => void {
  const plan = expressivePlan(text);
  if (!speechAvailable() || plan.length === 0) {
    options.onDone?.();
    return () => {};
  }

  const synth = window.speechSynthesis;
  synth.cancel();
  const voice = pickVoice();
  let cancelled = false;
  let timer = 0;
  let index = 0;

  const finish = () => {
    if (cancelled) return;
    cancelled = true;
    options.onDone?.();
  };

  const next = () => {
    if (cancelled) return;
    const segment = plan[index];
    if (!segment) { finish(); return; }
    index += 1;

    const utterance = new SpeechSynthesisUtterance(segment.text);
    if (voice) utterance.voice = voice;
    utterance.lang = voice?.lang ?? 'fr-FR';
    utterance.rate = segment.rate;
    utterance.pitch = segment.pitch;
    utterance.volume = 1;
    utterance.onend = () => {
      if (cancelled) return;
      timer = window.setTimeout(next, segment.pauseAfter);
    };
    utterance.onerror = () => finish();
    synth.speak(utterance);
    options.onStart?.();
  };

  next();

  return () => {
    cancelled = true;
    window.clearTimeout(timer);
    if (synth.speaking || synth.pending) synth.cancel();
  };
}

/** Short one-off line (the voice preview in the controls). */
export function speak(text: string, onDone?: () => void): () => void {
  return perform(text, { onDone });
}

export function stopSpeaking() {
  if (speechAvailable()) window.speechSynthesis.cancel();
}
