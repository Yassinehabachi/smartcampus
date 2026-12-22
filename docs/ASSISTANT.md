# SmartCampus assistant

A natural-language assistant built into the app. It answers questions about rooms, availability
and bookings from the **real database**, and it can **prepare** a booking or a cancellation that
the user confirms with one click.

It is not a keyword bot: answers come from an **open-source LLM** (`openai/gpt-oss-120b`, open
weights, Apache 2.0) served by Groq's free tier, driven by **function calling** on the app's data.

## How it works

```
Browser (Assistant page)
   │  POST /api/assistant/chat  (JWT)
   ▼
AssistantController ──► AssistantService ──► GroqLlmClient ──► provider (chat/completions)
                              │                                      │
                              │  ◄── tool call request (tool_calls) ◄─┘
                              ▼
                        AssistantTools ──► RoomRepository / ReservationService (JPA, H2 or PostgreSQL)
```

1. The service sends the model a system prompt (role, today's date, the four standard slots, rules)
   and the recent conversation.
2. The model picks tools: `list_rooms`, `room_details`, `check_availability`, `day_reservations`,
   `my_reservations` to read; `prepare_reservation`, `prepare_cancellation` to prepare an action.
3. Tools read the database and return JSON; the model writes the final answer from those rows
   (loop capped at 4 rounds).
4. The answer comes back with the list of tools used and, when relevant, the proposal to confirm.

## Writing to the app: the confirmation step

The model never triggers a write. It prepares a proposal:

1. `prepare_reservation` checks the room, the date and the slot, then returns a proposal
   (readable summary, opaque id, 10-minute expiry) and writes nothing. `prepare_cancellation`
   does the same for one of the **authenticated user's own** bookings.
2. The interface shows the proposal with **Confirmer** and **Annuler** buttons.
3. `POST /api/assistant/actions/{id}/confirm` executes it. Only then are the rules checked again:
   room exists, date not in the past, slot still free, booking still owned by the same user.
   The proposal is single-use and bound to the account.
4. `DELETE /api/assistant/actions/{id}` drops the proposal: nothing is written.

What this buys:

- a model answer cannot create two bookings, nor one the user never saw;
- a forgotten proposal expires after 10 minutes;
- a slot taken between the proposal and the confirmation returns a conflict (HTTP 409) instead of
  writing;
- cancellation is limited to the user's own bookings (HTTP 404 for anyone else's, without
  revealing that it exists).

The assistant only proposes the four slots the booking page offers
(`08:30-10:30`, `10:30-12:30`, `14:30-16:30`, `16:30-18:30`), so a booking made in the chat is one
the UI would have allowed. `POST /api/reservations` still accepts any well-formed, free slot.

## Guard rails

- JWT required on every `/api/assistant/**` route.
- No write without an explicit confirmation: the only writing route is
  `POST /api/assistant/actions/{id}/confirm`, called by the button.
- No personal data sent to the model: no username, no e-mail, no booking id. Proposals are bound to
  the account server-side; the tool results carry only room, date and slot.
- One proposal per conversation turn, at most 5 pending per user, 10-minute expiry.
- 30 questions / 10 minutes per user (HTTP 429), empty or > 2000-character question refused (HTTP 400).
- Provider outage: HTTP 503 with a clear message, shown in the interface.
- API key server-side only, never in the front-end nor in the repository.

## Configuration

| Variable | Default | Role |
|---|---|---|
| `ASSISTANT_LLM_API_KEY` | *(empty)* | Provider key. Without it the page shows "Assistant non configuré". |
| `ASSISTANT_LLM_MODEL` | `openai/gpt-oss-120b` | Open-source model. |
| `ASSISTANT_LLM_BASE_URL` | `https://api.groq.com/openai/v1` | Any OpenAI-compatible provider (Ollama, vLLM, OpenRouter…). |
| `ASSISTANT_LLM_TIMEOUT_SECONDS` | `30` | Per-call timeout. |
| `ASSISTANT_LLM_MAX_TOKENS` | `900` | Maximum answer length. |
| `ASSISTANT_RATE_LIMIT_REQUESTS` | `30` | Questions per window and per user. |
| `ASSISTANT_RATE_LIMIT_WINDOW_MINUTES` | `10` | Window size. |

Without a key the assistant fails cleanly: `GET /api/assistant/status` returns `configured: false`,
the page shows an explicit banner, and `POST /api/assistant/chat` answers HTTP 503 naming the
variable to set. Rooms, bookings and cancellation keep working.

### Getting a free key (2 minutes)

1. https://console.groq.com → sign in with an e-mail, click the link you receive.
2. **API Keys** → **Create API Key** → copy it (`gsk_...`).
3. Export it, never commit it:

```bash
export ASSISTANT_LLM_API_KEY=gsk_...     # local run
```

## Run it locally

```bash
mvn spring-boot:run                      # H2 in memory, demo data seeded, port 8080
cd frontend && npm install && npm run dev   # http://localhost:5173
```

Sign in (`yassine` / `campus2026` by default), then open **Assistant**.

To exercise the whole flow without a key, run the offline stub instead of a provider:

```bash
python3 tools/fake-llm.py &
ASSISTANT_LLM_BASE_URL=http://127.0.0.1:8099/v1 ASSISTANT_LLM_API_KEY=demo mvn spring-boot:run
```

`tools/fake-llm.py` is a scripted stub, not a model: it only replays a fixed tool-call sequence so
the HTTP path can be shown offline. Never deploy it.

## Rate limit on the free tier (read this before a demo)

Groq caps the free tier at **8 000 tokens per minute** for this model. One question costs roughly
1 500 tokens per round (system prompt + 7 tool definitions + tool results), and a booking takes
three rounds: **budget 4 000 to 5 000 tokens per booking**.

In practice that is **about one question per minute**. Two questions within a minute return HTTP
429 ("Rate limit reached ... tokens per minute"), which the app surfaces as **HTTP 503** with
"Le service LLM a refusé la requête (HTTP 429)"; no proposal is created and nothing is written.
Retry 10 to 20 seconds later.

For a demo in front of a jury:

1. ask the availability question, read the answer;
2. wait for the minute to roll over, then ask for the booking;
3. confirm the proposal (confirmation does not call the model, it is instant);
4. for the cancellation, wait another minute before asking.

Measured on 22 December 2026 with `openai/gpt-oss-120b`: 1.3-1.4 s per complete answer, correct
tool choice on "salles libres demain à 10h30", on "réserve-moi la salle TP DevOps demain de 10h30
à 12h30" (check_availability then prepare_reservation) and on "annule ma réservation de demain à
10h30" (my_reservations then prepare_cancellation). A paid tier removes the limit.

## Concurrency: two simultaneous confirmations

"No overlapping booking" is only true if the check and the write cannot be interleaved. Creation is
therefore serialised **per room**:

1. `prepare()` validates the room, the date and the slot (fast failure, no lock);
2. the transaction locks the room row (`@Lock(PESSIMISTIC_WRITE)` -> `SELECT ... FOR UPDATE`);
3. the overlap is **re-checked under the lock**, then the booking is inserted, in the same
   transaction.

The second transaction waits for the lock, then sees the first booking (READ COMMITTED) and gets a
409. A proposal is also **single-use**: it is removed atomically from memory before the write, so two
simultaneous clicks give one success and 404s for the rest.

### Known limit: several replicas

Pending proposals are kept **in memory, per instance**. With several replicas, a proposal created on
one pod cannot be confirmed on another: the user gets "this proposal no longer exists" and has to
ask again. Nothing can be written twice, since the proposal is single-use server-side; a genuinely
multi-replica deployment needs sticky sessions or a shared store (Redis, a dedicated table), which
is not done here. Single-instance demos, local runs and `docker compose` are unaffected.

Verified by `ConcurrentBookingPostgresTest` on a **real PostgreSQL** started by the test
(`embedded-postgres`, nothing to install): 8 simultaneous threads on pairwise overlapping slots,
5 rounds, the same proposal confirmed by 8 threads, and a proposal racing a direct booking of the
same slot. Without the lock 5 of 8 bookings were accepted in a round; with it, exactly one.

## Tests

```bash
mvn test                  # 46 tests, including 32 on the assistant and the slot rules
cd frontend && npm test   # 6 tests on the assistant page
```

Covered: tools grounded on real rows, history forwarded, empty question refused, missing key,
rate limit, HTTP 401/503/429; a proposal writes nothing, confirmation creates the booking once,
another account cannot confirm it, expiry is refused, a slot taken in between returns a conflict,
cancellation only sees the owner's bookings, an ambiguous cancellation asks for the room, slots are
normalised and overlaps detected; the page shows the proposal, confirms it, drops it and displays
the conflict error.

## Example questions

- "Quelles salles sont libres demain à 10h30 ?"
- "Quelle salle pour 30 personnes ?"
- "Quelles sont mes réservations ?"
- "Réserve-moi une salle demain de 10h30 à 12h30" → proposal to confirm
- "Annule ma réservation de demain à 10h30" → proposal to confirm
