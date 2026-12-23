import { FormEvent, KeyboardEvent, useEffect, useRef, useState } from 'react';
import { Bot, Check, Send, X } from 'lucide-react';
import { api, ApiError, type AssistantAction, type AssistantStatus, type AssistantTurn } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { MessageText } from '@/components/MessageText';
import { cn } from '@/lib/utils';

interface Message {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  tools?: string[];
  action?: AssistantAction | null;
  busy?: boolean;
  error?: string | null;
  done?: string | null;
}

const SUGGESTIONS = [
  'Quelles salles sont libres demain à 10h30 ?',
  'Quelles sont mes réservations ?',
  'Réserve-moi une salle de 30 places demain de 10h30 à 12h30',
];

export interface AssistantChatProps {
  /** Tighter chrome for the floating panel: no outer card padding, shorter log. */
  compact?: boolean;
  /** Lets the avatar show that the assistant is working. */
  onBusyChange?: (busy: boolean) => void;
  /** Called with the assistant's answer, so Charlie can read it out loud. */
  onReply?: (text: string) => void;
  /** Called when the answer failed, so Charlie stays quiet instead of reading an error. */
  onError?: (message: string) => void;
  /** Distinct id when two chats can be on screen at once (page + Charlie's panel). */
  inputId?: string;
  /** The panel is opened by a click, so the caret belongs in the field. */
  autoFocusInput?: boolean;
}

/**
 * The assistant conversation itself, shared by the Assistant page and Charlie's panel.
 * One implementation means the panel can never drift from the page: same endpoint, same
 * confirmation rules, same guard rails.
 */
export function AssistantChat({
  compact = false,
  onBusyChange,
  onReply,
  onError,
  inputId = 'assistant-input',
  autoFocusInput = false,
}: AssistantChatProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<AssistantStatus | null>(null);
  const nextId = useRef(1);
  const logRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    api.assistantStatus()
      .then((result) => { if (active) setStatus(result); })
      .catch(() => { if (active) setStatus(null); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const log = logRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [messages, pending]);

  useEffect(() => {
    onBusyChange?.(pending);
  }, [pending, onBusyChange]);

  async function send(question: string) {
    const text = question.trim();
    if (text === '' || pending) return;

    const history: AssistantTurn[] = messages.slice(-8).map((message) => ({
      role: message.role,
      content: message.content,
    }));

    setMessages((current) => [...current, { id: nextId.current++, role: 'user', content: text }]);
    setInput('');
    setError(null);
    setPending(true);

    try {
      const answer = await api.assistantChat(text, history);
      setMessages((current) => [...current, {
        id: nextId.current++,
        role: 'assistant',
        content: answer.reply,
        tools: (answer.tools ?? []).map((tool) => tool.label),
        action: answer.action,
        error: null,
        done: null,
      }]);
      onReply?.(answer.reply);
    } catch (cause) {
      const message = cause instanceof ApiError
        ? cause.message
        : "L'assistant n'a pas répondu. Réessayez dans un instant.";
      setError(message);
      onError?.(message);
    } finally {
      setPending(false);
    }
  }

  function patch(id: number, changes: Partial<Message>) {
    setMessages((current) => current.map((message) => (
      message.id === id ? { ...message, ...changes } : message
    )));
  }

  async function confirm(message: Message) {
    if (!message.action || message.busy) return;
    patch(message.id, { busy: true, error: null });
    try {
      const result = await api.assistantConfirm(message.action.id);
      patch(message.id, { busy: false, action: null, done: result.message });
    } catch (cause) {
      patch(message.id, {
        busy: false,
        error: cause instanceof ApiError ? cause.message : "L'action n'a pas pu être confirmée.",
      });
    }
  }

  async function discard(message: Message) {
    if (!message.action || message.busy) return;
    const action = message.action;
    patch(message.id, { busy: true, error: null });
    try {
      await api.assistantDiscard(action.id);
      patch(message.id, { busy: false, action: null, done: 'Proposition annulée.' });
    } catch (cause) {
      patch(message.id, {
        busy: false,
        error: cause instanceof ApiError ? cause.message : "Impossible d'abandonner la proposition.",
      });
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void send(input);
  }

  function keyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void send(input);
    }
  }

  const notConfigured = status !== null && !status.configured;
  const body = (
    <>
      {notConfigured && (
        <p role="alert" className="mb-4 rounded-md border border-destructive/25 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          Assistant non configuré : définissez <code>ASSISTANT_LLM_API_KEY</code> puis redémarrez le serveur.
          Le reste de l'application fonctionne normalement.
        </p>
      )}

      <div className={cn('mb-4 flex items-center justify-between gap-3', compact && 'mb-2')}>
        <div className="flex items-center gap-2">
          {!compact && <Bot className="h-5 w-5 text-foreground" />}
          {!compact && <h2 className="font-semibold">Conversation</h2>}
          {compact && status?.configured && (
            <span className="text-[0.7rem] text-muted-foreground">{status.model} · {status.provider}</span>
          )}
        </div>
        <div className="flex items-center gap-3">
          {status?.configured && !compact && (
            <span className="text-xs text-muted-foreground">{status.model} · {status.provider}</span>
          )}
          {messages.length > 0 && (
            <Button variant="ghost" size="sm" disabled={pending}
              onClick={() => { setMessages([]); setError(null); }}>Effacer</Button>
          )}
        </div>
      </div>

      <div ref={logRef} role="log" aria-live="polite"
        className={cn('flex flex-col gap-3 overflow-y-auto pr-1', compact ? 'max-h-[46vh]' : 'max-h-[52vh]')}>
        {messages.length === 0 && !pending && (
          <div className="text-sm text-muted-foreground">
            <p className="mb-2">Commencez par une question, par exemple :</p>
            <div className="flex flex-col gap-2">
              {SUGGESTIONS.map((suggestion) => (
                <button key={suggestion} type="button" onClick={() => void send(suggestion)}
                  className="rounded-md border border-border bg-card px-3 py-2 text-left text-sm text-foreground transition-colors hover:border-foreground/20 hover:bg-secondary">
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((message) => (
          <article key={message.id}
            className={cn('max-w-[min(720px,100%)] rounded-xl border px-4 py-3',
              message.role === 'user' ? 'self-end border-border bg-secondary' : 'self-start border-border bg-card')}>
            <span className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.04em] text-muted-soft">
              {message.role === 'user' ? 'Vous' : 'Assistant'}
            </span>
            <MessageText content={message.content} />

            {message.tools && message.tools.length > 0 && (
              <ul aria-label="Données consultées" className="mt-2 flex flex-wrap gap-1.5">
                {message.tools.map((tool, index) => (
                  <li key={`${tool}-${index}`} className="rounded-full border border-border bg-card px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                    {tool}
                  </li>
                ))}
              </ul>
            )}

            {message.action && (
              <div role="group" aria-label="Proposition à confirmer"
                className="mt-3 rounded-lg border border-border bg-secondary p-3">
                <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-muted-foreground">À confirmer</p>
                <p className="mt-1 text-sm font-medium">{message.action.summary}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Rien n'est enregistré avant votre confirmation. La proposition expire après 10 minutes.
                </p>
                <div className="mt-3 flex gap-2">
                  <Button size="sm" disabled={message.busy} onClick={() => void confirm(message)}>
                    <Check className="h-4 w-4" /> {message.busy ? 'Confirmation…' : 'Confirmer'}
                  </Button>
                  <Button size="sm" variant="outline" disabled={message.busy} onClick={() => void discard(message)}>
                    <X className="h-4 w-4" /> Annuler
                  </Button>
                </div>
                {message.error && <p role="alert" className="mt-2 text-sm font-medium text-destructive">{message.error}</p>}
              </div>
            )}

            {message.done && <p role="status" className="mt-2 text-sm font-medium text-success">{message.done}</p>}
          </article>
        ))}

        {pending && (
          <article className="self-start rounded-lg border border-border bg-card px-4 py-3 text-sm italic text-muted-foreground">
            Recherche dans les salles et les réservations…
          </article>
        )}

        {error && <p role="alert" className="text-sm font-medium text-destructive">{error}</p>}
      </div>

      <form onSubmit={submit} className="mt-4 flex items-end gap-3">
        <label className="sr-only" htmlFor={inputId}>Votre question</label>
        <textarea id={inputId} rows={2} value={input} disabled={pending} autoFocus={autoFocusInput}
          placeholder="Ex. : quelles salles sont libres vendredi à 14h30 ?"
          onChange={(event) => setInput(event.target.value)} onKeyDown={keyDown}
          className="min-h-14 flex-1 resize-y rounded-md border border-border bg-card px-3 py-2 text-sm transition-colors placeholder:text-muted-soft hover:border-foreground/20 focus:border-foreground focus:outline-none" />
        <Button type="submit" disabled={pending || input.trim() === ''}>
          <Send className="h-4 w-4" /> Envoyer
        </Button>
      </form>
      <p className="mt-2 text-xs text-muted-foreground">
        L'assistant prépare les réservations et les annulations : rien n'est enregistré sans votre confirmation.
      </p>
    </>
  );

  if (compact) return <div>{body}</div>;
  return <Card><CardContent className="p-5 md:p-6">{body}</CardContent></Card>;
}
