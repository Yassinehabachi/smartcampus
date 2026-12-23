import { useCallback, useEffect, useRef, useState } from 'react';
import { EyeOff, Volume2, VolumeX, X } from 'lucide-react';
import {
  charlieBus, charliePrefs, perform, speechAvailable, stopSpeaking, takeGreeting, useCharliePrefs,
  HIDE_LINE, SHOW_LINE, VOICE_ON_LINE,
  type CharlieMood,
} from '@/lib/charlie';
import { AssistantChat } from '@/components/AssistantChat';
import { CharlieAvatar } from '@/components/charlie/CharlieAvatar';
import { cn } from '@/lib/utils';

/** What the small caption under his name says, so the state is readable without guessing. */
const CAPTION: Record<CharlieMood, string> = {
  idle: 'En ligne',
  listening: 'À l’écoute',
  thinking: 'Il réfléchit…',
  speaking: 'Il répond…',
  happy: 'Content',
  error: 'Un souci',
};

function bubbleText(text: string): string {
  const clean = text
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\*\*|__|\*|_/g, '')
    .replace(/^[-•]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
  return clean.length > 140 ? `${clean.slice(0, 137).trimEnd()}…` : clean;
}

/**
 * Charlie: the companion in the corner of every page.
 *
 * He idles (breathing, blinking, following the pointer), reacts to what happens in the app,
 * and opens the assistant when clicked. Voice is opt-in and uses the browser's own engine.
 * Turning him off is saved, so he stays off after a reload.
 */
export function Charlie() {
  const prefs = useCharliePrefs();
  const [open, setOpen] = useState(false);
  const [mood, setMood] = useState<CharlieMood>('idle');
  const [bubble, setBubble] = useState<string | null>(null);
  const [thinking, setThinking] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const stopSpeech = useRef<() => void>(() => {});
  const moodTimer = useRef(0);
  const bubbleTimer = useRef(0);

  const baseMood: CharlieMood = thinking ? 'thinking' : speaking ? 'speaking' : open ? 'listening' : 'idle';

  /** Show a mood for a moment, then fall back to whatever the app is doing. */
  const flash = useCallback((next: CharlieMood, ms = 2200) => {
    setMood(next);
    window.clearTimeout(moodTimer.current);
    moodTimer.current = window.setTimeout(() => setMood('idle'), ms);
  }, []);

  const showBubble = useCallback((text: string, ms = 9000) => {
    setBubble(text);
    window.clearTimeout(bubbleTimer.current);
    bubbleTimer.current = window.setTimeout(() => setBubble(null), ms);
  }, []);

  const hide = useCallback(() => {
    // Whatever was being said stops here: a goodbye never talks over the assistant.
    stopSpeech.current();
    const leave = () => {
      setSpeaking(false);
      setOpen(false);
      setBubble(null);
      charliePrefs.set({ enabled: false });
    };
    if (!prefs.voice || !speechAvailable()) {
      leave();
      return;
    }
    setSpeaking(true);
    setMood('speaking');
    // Hard stop after two seconds even if the engine never reports the end of the line.
    const fallback = window.setTimeout(leave, 2200);
    stopSpeech.current = perform(HIDE_LINE, {
      onDone: () => {
        window.clearTimeout(fallback);
        leave();
      },
    });
  }, [prefs.voice]);

  // Reactions from the rest of the app: a confirmed booking, a finished deploy, an error.
  useEffect(() => charlieBus.subscribe((event) => {
    // A failure is never read out loud, and it cuts whatever was being said.
    if (event.mood === 'error') {
      stopSpeech.current();
      setSpeaking(false);
    }
    flash(event.mood, event.mood === 'happy' ? 2800 : 2000);
    if (event.message) showBubble(event.message, event.mood === 'error' ? 12000 : 7000);
  }), [flash, showBubble]);

  useEffect(() => {
    if (!prefs.enabled) {
      stopSpeaking();
      setOpen(false);
      setBubble(null);
    }
  }, [prefs.enabled]);

  // Saying hello again, once, when the avatar is switched back on.
  useEffect(() => {
    if (!prefs.enabled || !takeGreeting()) return;
    if (!prefs.voice || !speechAvailable()) return;
    setSpeaking(true);
    setMood('speaking');
    const fallback = window.setTimeout(() => { setSpeaking(false); setMood('idle'); }, 2200);
    stopSpeech.current = perform(SHOW_LINE, {
      onDone: () => {
        window.clearTimeout(fallback);
        setSpeaking(false);
        flash('happy', 1200);
      },
    });
  }, [prefs.enabled, prefs.voice, flash]);

  useEffect(() => () => {
    window.clearTimeout(moodTimer.current);
    window.clearTimeout(bubbleTimer.current);
    stopSpeech.current();
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const handleReply = useCallback((text: string) => {
    if (prefs.voice && speechAvailable()) {
      stopSpeech.current();
      setSpeaking(true);
      setMood('speaking');
      stopSpeech.current = perform(text, {
        onDone: () => {
          setSpeaking(false);
          flash('happy', 1400);
        },
      });
      showBubble(bubbleText(text), 7000);
      return;
    }
    flash('happy', 2000);
    if (!open) showBubble(bubbleText(text));
  }, [flash, open, prefs.voice, showBubble]);

  /** An error is never read out loud: the mood goes red, the voice stops. */
  const handleError = useCallback((message: string) => {
    stopSpeech.current();
    setSpeaking(false);
    setMood('error');
    showBubble(bubbleText(message), 9000);
  }, [showBubble]);

  const toggleVoice = () => {
    const next = !prefs.voice;
    charliePrefs.set({ voice: next });
    if (!next) {
      stopSpeech.current();
      stopSpeaking();
      setSpeaking(false);
      flash('idle', 0);
      return;
    }
    setSpeaking(true);
    setMood('speaking');
    stopSpeech.current = perform(VOICE_ON_LINE, {
      onDone: () => {
        setSpeaking(false);
        flash('happy', 1200);
      },
    });
  };

  if (!prefs.enabled) return null;

  const shownMood: CharlieMood = mood === 'idle' ? baseMood : mood;

  return (
    <div className="group fixed bottom-4 right-4 z-40 flex flex-col items-end print:hidden">
      {open && (
        <section
          aria-label="Assistant Charlie"
          className="ch-panel-in mb-3 w-[min(430px,calc(100vw-2rem))] rounded-xl border border-border bg-card p-4 shadow-[0_4px_12px_rgba(0,0,0,0.10)]"
        >
          <header className="mb-3 flex items-center gap-3 border-b pb-3">
            <CharlieAvatar mood={shownMood} size={38} mini />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold leading-tight">Charlie</p>
              <p className="text-xs text-muted-foreground">{CAPTION[shownMood]}</p>
            </div>
            <button type="button" onClick={toggleVoice}
              aria-pressed={prefs.voice}
              title={prefs.voice ? 'Couper la voix' : 'Lire les réponses à haute voix'}
              aria-label={prefs.voice ? 'Couper la voix de Charlie' : 'Activer la voix de Charlie'}
              className={cn('rounded-md p-2 text-muted-foreground hover:bg-secondary hover:text-foreground',
                prefs.voice && 'text-primary')}>
              {prefs.voice ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>
            <button type="button" onClick={() => setOpen(false)} aria-label="Fermer l’assistant Charlie"
              className="rounded-md p-2 text-muted-foreground hover:bg-secondary hover:text-foreground">
              <X className="h-4 w-4" />
            </button>
          </header>
          <AssistantChat
            compact
            inputId="charlie-input"
            autoFocusInput
            onBusyChange={setThinking}
            onReply={handleReply}
            onError={handleError}
          />
        </section>
      )}

      {bubble && !open && (
        <div role="status"
          className="mb-2 mr-1 max-w-[260px] rounded-xl rounded-br-sm border border-border bg-card px-3 py-2 text-sm shadow-[0_4px_12px_rgba(0,0,0,0.08)]">
          {bubble}
        </div>
      )}

      <div className="flex items-end gap-1">
        <div className="mb-3 flex flex-col gap-1 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
          <button type="button" onClick={toggleVoice} aria-pressed={prefs.voice}
            title={prefs.voice ? 'Couper la voix' : 'Activer la voix'}
            aria-label={prefs.voice ? 'Couper la voix de Charlie' : 'Activer la voix de Charlie'}
            className="grid h-7 w-7 place-items-center rounded-full border border-border bg-card text-muted-foreground shadow-pill hover:text-foreground">
            {prefs.voice ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
          </button>
          <button type="button" onClick={hide} title="Cacher Charlie"
            aria-label="Cacher Charlie"
            className="grid h-7 w-7 place-items-center rounded-full border border-border bg-card text-muted-foreground shadow-pill hover:text-foreground">
            <EyeOff className="h-3.5 w-3.5" />
          </button>
        </div>

        <button
          type="button"
          data-charlie-avatar
          onClick={() => { setOpen((value) => !value); flash('happy', 900); }}
          aria-expanded={open}
          aria-label={open ? 'Fermer l’assistant Charlie' : 'Ouvrir l’assistant Charlie'}
          className={cn(
            'grid h-[76px] w-[76px] place-items-center rounded-full bg-card/80 ring-1 ring-border shadow-[0_4px_12px_rgba(0,0,0,0.10)] backdrop-blur transition-transform sm:h-[96px] sm:w-[96px]',
            'hover:-translate-y-0.5 hover:shadow-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          )}
        >
          <CharlieAvatar mood={shownMood} size={96} className="h-auto w-full" />
        </button>
      </div>
    </div>
  );
}
