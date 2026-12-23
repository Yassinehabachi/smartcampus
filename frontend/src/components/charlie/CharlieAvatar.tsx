import { useEffect, useRef, useState } from 'react';
import type { CharlieMood } from '@/lib/charlie';

/**
 * Charlie, drawn as vector art.
 *
 * Why vector and not a 3D VRM avatar: see docs/CHARLIE.md. Short version - this is ~14 KB of
 * markup that renders identically on a 4 GB laptop without a GPU, it needs no licensed model
 * file, and every state (idle, listening, thinking, speaking) is one prop.
 *
 * All motion lives in CSS keyframes in index.css, so a mood change costs one class swap and
 * `prefers-reduced-motion` turns the whole thing still.
 */

interface CharlieAvatarProps {
  mood: CharlieMood;
  size?: number;
  /** Small version for the panel header: no aura, no shadow. */
  mini?: boolean;
  /** Lets the parent size the drawing with CSS instead of the pixel attributes. */
  className?: string;
}

/** Eyes follow the pointer a little, which is what makes him feel alive rather than looping. */
function useGaze(enabled: boolean) {
  const [gaze, setGaze] = useState({ x: 0, y: 0 });
  const frame = useRef(0);

  useEffect(() => {
    if (!enabled || typeof requestAnimationFrame !== 'function') return;
    const onMove = (event: PointerEvent) => {
      cancelAnimationFrame(frame.current);
      frame.current = requestAnimationFrame(() => {
        const nx = (event.clientX / window.innerWidth - 0.5) * 2;
        const ny = (event.clientY / window.innerHeight - 0.5) * 2;
        setGaze({ x: Math.max(-2.6, Math.min(2.6, nx * 2.6)), y: Math.max(-1.8, Math.min(1.8, ny * 1.8)) });
      });
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      cancelAnimationFrame(frame.current);
    };
  }, [enabled]);

  return gaze;
}

/** Random blinking, so the rhythm never looks like a loop. */
function useBlink(active: boolean) {
  const [closed, setClosed] = useState(false);
  useEffect(() => {
    if (!active) { setClosed(false); return; }
    let timer = 0;
    let shut = 0;
    const schedule = () => {
      timer = window.setTimeout(() => {
        setClosed(true);
        shut = window.setTimeout(() => { setClosed(false); schedule(); }, 130);
      }, 2600 + Math.random() * 4200);
    };
    schedule();
    return () => { window.clearTimeout(timer); window.clearTimeout(shut); };
  }, [active]);
  return closed;
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

const EYE = { left: 80, right: 120, y: 104 };

export function CharlieAvatar({ mood, size = 96, mini = false, className }: CharlieAvatarProps) {
  const reduced = prefersReducedMotion();
  const animated = !reduced;
  const gaze = useGaze(animated && mood !== 'thinking');
  const blink = useBlink(animated && mood !== 'happy');
  const happy = mood === 'happy';
  const speaking = mood === 'speaking';
  const listening = mood === 'listening';
  const thinking = mood === 'thinking';
  const error = mood === 'error';
  const lookUp = thinking ? { x: -1.4, y: -2.2 } : { x: gaze.x, y: gaze.y };

  return (
    <svg
      viewBox="0 0 200 220"
      width={size}
      height={(size * 220) / 200}
      role="img"
      aria-hidden={mini ? true : undefined}
      aria-label={mini ? undefined : 'Charlie, l’assistant du campus'}
      className={className ? `overflow-visible ${className}` : 'overflow-visible'}
    >
      <defs>
        <radialGradient id="ch-aura" cx="50%" cy="45%" r="50%">
          <stop offset="0%" stopColor={error ? '#fca5a5' : '#a5b4fc'} stopOpacity="0.55" />
          <stop offset="70%" stopColor={error ? '#fca5a5' : '#a5b4fc'} stopOpacity="0.12" />
          <stop offset="100%" stopColor="#a5b4fc" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="ch-skin" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fce4d3" />
          <stop offset="100%" stopColor="#efc7ab" />
        </linearGradient>
        <linearGradient id="ch-hair" x1="0.2" y1="0" x2="0.9" y2="1">
          <stop offset="0%" stopColor="#4a3f7d" />
          <stop offset="55%" stopColor="#2c2850" />
          <stop offset="100%" stopColor="#1d1a3a" />
        </linearGradient>
        <linearGradient id="ch-hood" x1="0" y1="0" x2="0.6" y2="1">
          <stop offset="0%" stopColor="#6366f1" />
          <stop offset="100%" stopColor="#3f3bb0" />
        </linearGradient>
        <radialGradient id="ch-iris" cx="50%" cy="35%" r="65%">
          <stop offset="0%" stopColor="#8b5cf6" />
          <stop offset="60%" stopColor="#5b4bd6" />
          <stop offset="100%" stopColor="#312a80" />
        </radialGradient>
        <filter id="ch-soft" x="-30%" y="-30%" width="160%" height="160%">
          <feDropShadow dx="0" dy="2.5" stdDeviation="3" floodColor="#1e1b4b" floodOpacity="0.22" />
        </filter>
      </defs>

      {!mini && (
        <circle cx="100" cy="112" r="76" fill="url(#ch-aura)" className={animated ? 'ch-aura' : undefined} />
      )}
      {!mini && <ellipse cx="100" cy="209" rx="34" ry="5.5" fill="#1e1b4b" opacity="0.13" />}

      {/* body: breathing */}
      <g className={animated ? 'ch-breathe' : undefined} filter={mini ? undefined : 'url(#ch-soft)'}>
        <path d="M62 200c0-20 4-34 16-40 8-4 14-5 22-5s14 1 22 5c12 6 16 20 16 40 0 4-2 6-6 6H68c-4 0-6-2-6-6z" fill="url(#ch-hood)" />
        <path d="M84 156c6 7 26 7 32 0" fill="none" stroke="#c7d2fe" strokeWidth="3" strokeLinecap="round" opacity="0.75" />
        <path d="M100 172c-6 0-9 4-9 9s3 9 9 9 9-4 9-9-3-9-9-9z" fill="#ffffff" opacity="0.18" />
        <path d="M96 179h8M96 183h8" stroke="#ffffff" strokeWidth="1.8" strokeLinecap="round" opacity="0.85" />
        <circle cx="68" cy="188" r="7" fill="url(#ch-skin)" />
        <circle cx="132" cy="188" r="7" fill="url(#ch-skin)" />
      </g>

      {/* head: gentle bob */}
      <g className={animated ? 'ch-bob' : undefined}>
        <path d="M92 138h16v12a8 8 0 0 1-16 0z" fill="#e7b99b" />
        <ellipse cx="100" cy="94" rx="50" ry="48" fill="url(#ch-hair)" />
        <ellipse cx="54" cy="102" rx="7" ry="9" fill="url(#ch-skin)" />
        <ellipse cx="146" cy="102" rx="7" ry="9" fill="url(#ch-skin)" />
        <ellipse cx="100" cy="98" rx="46" ry="45" fill="url(#ch-skin)" />
        <ellipse cx="74" cy="118" rx="9" ry="4.4" fill="#f28b8b" opacity="0.34" />
        <ellipse cx="126" cy="118" rx="9" ry="4.4" fill="#f28b8b" opacity="0.34" />

        {/* eyebrows */}
        <path d={error ? 'M70 88q10-5 20 0' : 'M70 87q10-4 20-1'} fill="none" stroke="#3b3364" strokeWidth="2.6" strokeLinecap="round" />
        <path d={error ? 'M110 88q10-5 20 0' : 'M110 86q10-3 20 1'} fill="none" stroke="#3b3364" strokeWidth="2.6" strokeLinecap="round" />

        {/* eyes */}
        {happy ? (
          <>
            <path d="M70 106q10-11 20 0" fill="none" stroke="#241f45" strokeWidth="3.4" strokeLinecap="round" />
            <path d="M110 106q10-11 20 0" fill="none" stroke="#241f45" strokeWidth="3.4" strokeLinecap="round" />
          </>
        ) : blink ? (
          <>
            <path d="M70 106q10 4 20 0" fill="none" stroke="#241f45" strokeWidth="3" strokeLinecap="round" />
            <path d="M110 106q10 4 20 0" fill="none" stroke="#241f45" strokeWidth="3" strokeLinecap="round" />
          </>
        ) : (
          <>
            {[EYE.left, EYE.right].map((cx) => (
              <g key={cx}>
                <ellipse cx={cx} cy={EYE.y} rx={listening ? 12 : 11} ry={listening ? 13.5 : 12.5} fill="#ffffff" />
                <g transform={`translate(${lookUp.x} ${lookUp.y})`}>
                  <circle cx={cx} cy={EYE.y} r={listening ? 9 : 8.4} fill="url(#ch-iris)" />
                  <circle cx={cx} cy={EYE.y + 0.6} r={4.1} fill="#171334" />
                  <circle cx={cx - 2.8} cy={EYE.y - 3.4} r={2.7} fill="#ffffff" />
                  <circle cx={cx + 2.9} cy={EYE.y + 3.6} r={1.3} fill="#ffffff" opacity="0.8" />
                </g>
                <path d={`M${cx - 11.5} ${EYE.y - 4.5}q11.5-10 23 0`} fill="none" stroke="#241f45" strokeWidth="3.4" strokeLinecap="round" />
              </g>
            ))}
          </>
        )}

        <path d="M100 111v4" stroke="#d9a288" strokeWidth="2" strokeLinecap="round" />

        {/* mouth */}
        {speaking ? (
          <g className={animated ? 'ch-mouth' : undefined}>
            <ellipse cx="100" cy="125" rx="6.6" ry="5.4" fill="#7a2d3f" />
            <ellipse cx="100" cy="127.5" rx="4.2" ry="2.4" fill="#e8677f" />
          </g>
        ) : happy ? (
          <path d="M91 122q9 11 18 0q-9 5-18 0z" fill="#8c3145" />
        ) : error ? (
          <path d="M93 127q7-5 14 0" fill="none" stroke="#8c3145" strokeWidth="2.6" strokeLinecap="round" />
        ) : thinking ? (
          <circle cx="100" cy="125" r="2.6" fill="#8c3145" />
        ) : (
          <path d="M93 123q7 6 14 0" fill="none" stroke="#8c3145" strokeWidth="2.8" strokeLinecap="round" />
        )}

        {/* fringe + ahoge last so they sit on top of the face */}
        <path d="M50 96c0-30 22-52 50-52s50 22 50 52c-6-16-14-24-26-29-8 12-24 17-40 14-12 3-24 8-34 15z" fill="url(#ch-hair)" />
        <path d="M74 66c8 8 20 12 32 10" fill="none" stroke="#6d5fb5" strokeWidth="3" strokeLinecap="round" opacity="0.55" />
        <g className={animated ? 'ch-ahoge' : undefined}>
          <path d="M104 47c1-13 10-19 17-21" fill="none" stroke="#2c2850" strokeWidth="4.6" strokeLinecap="round" />
        </g>

        {/* headset: the one prop that says "assistant" */}
        <path d="M147 88c6 10 6 22-2 30" fill="none" stroke="#1f2937" strokeWidth="4.2" strokeLinecap="round" />
        <rect x="141" y="94" width="11" height="17" rx="5" fill="#1f2937" />
        <circle cx="146.5" cy="102" r="2.4" fill={listening || speaking ? '#38bdf8' : '#64748b'} />
        <path d="M150 112c2 12-6 18-18 19" fill="none" stroke="#1f2937" strokeWidth="3.2" strokeLinecap="round" />
        <circle cx="131" cy="131.5" r="3.4" fill={listening || speaking ? '#38bdf8' : '#334155'} />
        {listening && <circle cx="146.5" cy="102" r="7" fill="none" stroke="#38bdf8" strokeWidth="1.6" className={animated ? 'ch-pulse' : undefined} opacity="0.7" />}
      </g>

      {/* mood extras */}
      {thinking && (
        <g className={animated ? 'ch-dots' : undefined} fill="#6366f1">
          <circle cx="150" cy="52" r="3.4" />
          <circle cx="162" cy="42" r="4.2" className={animated ? 'ch-dot-2' : undefined} />
          <circle cx="176" cy="30" r="5" className={animated ? 'ch-dot-3' : undefined} />
        </g>
      )}
      {speaking && (
        <g fill="#6366f1" className={animated ? 'ch-bars' : undefined}>
          <rect x="152" y="52" width="3.4" height="12" rx="1.7" className={animated ? 'ch-bar' : undefined} />
          <rect x="159" y="46" width="3.4" height="24" rx="1.7" className={animated ? 'ch-bar-2' : undefined} />
          <rect x="166" y="50" width="3.4" height="16" rx="1.7" className={animated ? 'ch-bar-3' : undefined} />
        </g>
      )}
      {happy && (
        <g fill="#f59e0b" className={animated ? 'ch-sparkle' : undefined}>
          <path d="M168 46l2.6 6.4 6.4 2.6-6.4 2.6-2.6 6.4-2.6-6.4-6.4-2.6 6.4-2.6z" />
          <path d="M40 60l1.8 4.4 4.4 1.8-4.4 1.8-1.8 4.4-1.8-4.4-4.4-1.8 4.4-1.8z" opacity="0.85" />
        </g>
      )}
    </svg>
  );
}
