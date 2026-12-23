# Charlie, the companion in the app

Charlie is the small character in the bottom-right corner of every page. He idles (breathing,
blinking, following the pointer), reacts to what happens in the app (a booking saved, an error),
and opens the assistant when you click him. Voice is opt-in: he can read the assistant's answers
out loud with the browser's own engine.

Everything below is also the record of the choices made while building him, so the next person
can change the character without breaking the app.

## What was compared before drawing a line

| Option | Weight | Cost on a 4 GB laptop | Licence | Verdict |
| --- | --- | --- | --- | --- |
| **3D avatar: three.js + `@pixiv/three-vrm` + a VRM model** | three.js alone is ~118-125 kB gzipped for a trivial scene (three.js forum, Nov 2025); `@pixiv/three-vrm` 3.6.1 (MIT, `three >= 0.137`) adds its own loader, spring-bone and MToon material modules; a VRM file is typically 5-30 MB | WebGL context + skinning + per-frame bone math on integrated graphics; the heaviest option by far | VRoid sample models exist in two regimes: some are CC0 (`HairSample_*`, `β Ver AvatarSample_1..4`), `AvatarSample_A..C` come with their own conditions (free, commercial use allowed, no credit required). Downloading one needs a pixiv/VRoid Hub account | Rejected: needs an account to obtain the file, adds megabytes and a GPU dependency for a 96 px character |
| **Lottie / Rive animation file** | lottie-web ~250 kB, Rive's WASM runtime ~200 kB plus a `.riv` | Light-ish, but the runtime is a second animation engine | The runtime is MIT/ Apache; the *character* still has to be authored in a paid-tier editor or found with a usable licence | Rejected: no free authoring path for an original character, and the runtime buys nothing here |
| **Sprite sheet** | a few hundred kB of PNG | Cheap | Free anime sprite sheets with a clear licence are rare, and frame-based animation looks choppy at this size | Rejected: licence hunting for a worse result |
| **Hand-authored SVG + CSS keyframes** (chosen) | ~14 kB of markup, no new npm dependency, no new HTTP request (it ships inside the existing JS bundle) | No WebGL, no canvas, no per-frame JavaScript: the compositor runs the animations; `prefers-reduced-motion` turns them off | **Original artwork written for this repository**: no third-party model, texture or sprite, so no attribution or licence condition applies | Chosen |

The reference the product follows is Meta's Muse agent: a small, cute, expressive character that
is the entry point to the assistant rather than a menu item ("Muse ... a cuddly, doll-like AI
agent", NBC News, 24 Sep 2026; the App Store listing describes "expressive avatars" and voice
mode). Charlie is the same idea, at the scale of this app.

Measured effect on the bundle (`vite build`, before → after):

```
JS   261.71 kB → 288.52 kB   (gzip  83.04 kB → 90.71 kB)
CSS   14.31 kB →  22.45 kB   (gzip   3.87 kB →  5.38 kB)
```

No new dependency, no new network request, no lazy chunk to wait for: the avatar is part of the
first paint, so it cannot cause a layout shift (the position is `fixed`, and the page reserves
`pb-24` under the content so nothing important hides behind him).

## States

`idle`, `listening` (panel open), `thinking` (a request is in flight), `speaking` (reading a
reply), `happy` (a reply arrived, a booking was saved), `error`. Each state is one prop on
`CharlieAvatar`; all motion lives in `index.css` as `ch-*` keyframes with
`transform-box: view-box` origins, so a state change is a class swap, not a re-render loop.

Accessibility: the avatar is a real `<button>` with `aria-expanded` and a French label, the panel
is a labelled `<section>`, Escape closes it, the hover controls are reachable with Tab, and
`prefers-reduced-motion: reduce` disables every animation.

## Preferences

Stored in `localStorage` under `sc_charlie_v1` (`{enabled, voice}`), so a hidden Charlie stays
hidden after a reload. Three ways to change them: the hover controls next to the avatar, the
small character button in the sidebar footer, and the "Compagnon Charlie" card on the Système page.

## Voice

`window.speechSynthesis`, **on by default**. The browser's own voices are used, French first, and
the liveliest of the installed French voices when there is a choice; no key, no account, no audio
upload, nothing to pay. Markdown markers are stripped before a reply is read out (`speakable()`).

Delivery is not a flat read. `expressivePlan()` turns a reply into a little performance before
anything is spoken: sentences are split (a colon ends a clause, long sentences break at their
commas), and each segment gets its own pace, pitch and pause — a lift and a shorter breath on a
question, more energy on an exclamation, a beat after a very short line so the punchline lands,
a calmer voice for the long explanations so the short ones stand out, and no two neighbouring
segments on the same note. The plan is pure and unit-tested; `perform()` plays it one utterance
per segment so the timing survives.

Rules the voice follows:

- muted means silent, always: replies, greetings and goodbyes;
- an error is never read out loud, and it cuts whatever was playing;
- hiding Charlie plays one short line ("Bon, je me cache. À tout à l'heure !") before the avatar
  goes, with a hard stop at 2.2 s in case the engine never reports the end; coming back plays
  one short line ("Me revoilà ! Tu m'as manqué."). Both are cancelled by, and cancel, the
  assistant's speech, so two voices never overlap.

**No microphone input.** The browser's `SpeechRecognition` uploads the audio to the browser
vendor's speech service, which would break the rule that nothing leaves the machine beyond what
the assistant already sends to Groq. It can be added later, but as an explicit third toggle with
that cost stated next to it.

## The developer features

1. **Système page (`/system`) and `GET /api/system/status`.** A read-only view of the running
   system: API status and uptime, a real `SELECT 1` against the database with its latency, the
   build version/commit/time (from `META-INF/build-info.properties`, generated by the
   `build-info` goal of the Spring Boot Maven plugin), and whether the assistant has a key.
   Authenticated like every other `/api/**` route, and it never returns a secret: on a failing
   probe it reports the exception type only, because a JDBC exception message can carry the URL
   and the user name. This is the page to open in an interview when someone asks "how do you know
   it is running".
2. **Session latency readout (`lib/perf.ts`).** Every call made through `lib/api.ts` is timed in
   the browser and kept in a 60-sample ring buffer: p50, p95, error count, last call, and the last
   24 calls as a sparkline plus a per-route table. Nothing is sent anywhere; it answers the
   question a developer actually asks when the UI feels slow.

## Tests

- `src/test/charlie.test.tsx`: opens the panel, hides him and checks the preference survives a
  remount, checks the voice is on by default and that muting silences replies, greetings and
  goodbyes, that an error is never spoken, that a reply is delivered in several segments with
  different rates and pitches, that hiding and showing play their short lines, and the shape of
  the expressive plan itself (with a stubbed speech engine).
- `src/test/system.test.tsx`: renders the status page from the API, shows the degraded banner when
  the database is down, shows the session latency, and re-enables Charlie from the page.
- `src/test/java/com/example/demo/system/SystemStatusControllerTest.java`: the endpoint answers an
  authenticated caller with API/database/build/assistant facts, and 401 without a token.

## Limits

- Headless Chrome has no speech voices, so the `speaking` state could not be screenshotted with
  real audio; it is covered by the unit test and by the same prop/CSS path as the other states.
- The avatar is artwork, not a 3D model: no lip-sync to actual phonemes, and he does not walk
  around the page. If a VRM version is ever wanted, `@pixiv/three-vrm` is the path, behind a lazy
  chunk and with a licensed model recorded here.
