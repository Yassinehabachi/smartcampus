package com.example.demo.assistant;

import com.example.demo.assistant.dto.ActionResult;
import com.example.demo.assistant.dto.AssistantStatus;
import com.example.demo.assistant.dto.ChatAnswer;
import com.example.demo.assistant.dto.ChatRequest;
import java.security.Principal;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * SmartCampus assistant (open-source LLM + tools on the real data).
 *
 * The assistant reads and prepares actions; the only write path is /actions/{id}/confirm,
 * which the interface calls when the user clicks Confirmer.
 */
@RestController
@RequestMapping("/api/assistant")
public class AssistantController {

    private final AssistantService assistantService;
    private final AssistantActionService actionService;

    public AssistantController(AssistantService assistantService, AssistantActionService actionService) {
        this.assistantService = assistantService;
        this.actionService = actionService;
    }

    /** POST /api/assistant/chat — asks a question; the JWT subject identifies the user. */
    @PostMapping("/chat")
    public ChatAnswer chat(@RequestBody ChatRequest request, Principal principal) {
        return assistantService.chat(principal.getName(), request);
    }

    /** GET /api/assistant/status — tells the interface whether an LLM key is configured. */
    @GetMapping("/status")
    public AssistantStatus status() {
        return assistantService.status();
    }

    /** POST /api/assistant/actions/{id}/confirm — the user confirms a prepared action. */
    @PostMapping("/actions/{id}/confirm")
    public ActionResult confirm(@PathVariable String id, Principal principal) {
        return actionService.confirm(principal.getName(), id);
    }

    /** DELETE /api/assistant/actions/{id} — the user drops the proposal. */
    @DeleteMapping("/actions/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void discard(@PathVariable String id, Principal principal) {
        actionService.discard(principal.getName(), id);
    }
}
