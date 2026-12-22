"""Offline stub for the assistant: an OpenAI-compatible endpoint that replays a scripted
tool-call sequence.

It is NOT a model and must never be used in production. It exists so the whole HTTP path
(browser -> Spring -> /chat/completions -> tools -> proposal -> confirmation) can be exercised
without an API key, for a demo or a manual smoke test. With a real key, point
ASSISTANT_LLM_BASE_URL at the provider instead and this file is not used.

    python3 tools/fake-llm.py &                       # listens on 127.0.0.1:8099
    ASSISTANT_LLM_BASE_URL=http://127.0.0.1:8099/v1 \
    ASSISTANT_LLM_API_KEY=demo mvn spring-boot:run
"""
import json
import re
from datetime import date, timedelta
from http.server import BaseHTTPRequestHandler, HTTPServer

TOMORROW = (date.today() + timedelta(days=1)).isoformat()


def tool_call(call_id, name, args):
    return {
        "choices": [{
            "message": {
                "role": "assistant",
                "content": None,
                "tool_calls": [{
                    "id": call_id,
                    "type": "function",
                    "function": {"name": name, "arguments": json.dumps(args)},
                }],
            }
        }]
    }


def text(message):
    return {"choices": [{"message": {"role": "assistant", "content": message}}]}


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def _read_body(self):
        if "chunked" in (self.headers.get("Transfer-Encoding") or "").lower():
            data = b""
            while True:
                size = int(self.rfile.readline().strip() or b"0", 16)
                if size == 0:
                    self.rfile.readline()
                    return data
                data += self.rfile.read(size)
                self.rfile.read(2)
        return self.rfile.read(int(self.headers.get("Content-Length", 0)))

    def do_POST(self):
        body = json.loads(self._read_body() or b"{}")
        messages = body.get("messages", [])
        tool_results = [m for m in messages if m.get("role") == "tool"]
        user = ""
        for message in messages:
            if message.get("role") == "user":
                user = (message.get("content") or "").lower()
        rounds = len(tool_results)
        with open('/tmp/fake-llm-debug.log', 'a') as debug:
            debug.write(json.dumps({"roles": [m.get("role") for m in messages], "user": user}) + "\n")

        if "réservation" in user and ("annule" in user or "annuler" in user):
            if rounds == 0:
                payload = tool_call("c1", "my_reservations", {})
            elif rounds == 1:
                found = json.loads(tool_results[0]["content"]).get("reservations", [])
                if not found:
                    payload = text("Vous n'avez aucune réservation à annuler.")
                else:
                    first = next((r for r in found if r.get("date") == TOMORROW), found[0])
                    payload = tool_call("c2", "prepare_cancellation",
                                        {"date": first["date"], "time_slot": first["creneau"]})
            else:
                payload = text("La proposition d'annulation est prête : confirmez-la pour l'enregistrer.")
        elif "réserve" in user or "reserve" in user or "reserver" in user:
            if rounds == 0:
                payload = tool_call("c1", "check_availability",
                                    {"date": TOMORROW, "time_slot": "10:30"})
            elif rounds == 1:
                payload = tool_call("c2", "prepare_reservation",
                                    {"room_id": 2, "date": TOMORROW, "time_slot": "10:30-12:30"})
            else:
                payload = text(
                    "La salle TP DevOps B2 est libre demain de 10:30 à 12:30. "
                    "La proposition est prête : confirmez-la pour enregistrer la réservation."
                )
        elif "réservations" in user or "reservations" in user:
            payload = tool_call("c1", "my_reservations", {}) if rounds == 0 else text(
                "Voici vos réservations enregistrées."
            )
        else:
            if rounds == 0:
                payload = tool_call("c1", "list_rooms", {})
            else:
                payload = text(
                    "Voici les salles du campus. Dites-moi la date et le créneau qui vous intéressent "
                    "et je vérifie les disponibilités."
                )

        raw = json.dumps(payload).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)


if __name__ == "__main__":
    HTTPServer(("127.0.0.1", 8099), Handler).serve_forever()
