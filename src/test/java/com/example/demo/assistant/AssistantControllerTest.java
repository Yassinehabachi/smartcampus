package com.example.demo.assistant;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.example.demo.assistant.dto.ActionResult;
import com.example.demo.assistant.dto.AssistantStatus;
import com.example.demo.assistant.dto.ChatAnswer;
import com.example.demo.assistant.dto.PendingAction;
import com.example.demo.assistant.dto.ToolTrace;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:assistant-api;DB_CLOSE_DELAY=-1",
        "spring.datasource.username=sa",
        "spring.datasource.password="
})
@AutoConfigureMockMvc
class AssistantControllerTest {

    private static final String USER = "yassine";

    @Autowired
    private MockMvc mvc;

    @MockBean
    private AssistantService assistantService;

    @MockBean
    private AssistantActionService actionService;

    @Test
    void answersAnAuthenticatedQuestion() throws Exception {
        when(assistantService.chat(anyString(), any())).thenReturn(new ChatAnswer(
                "La salle Test est libre.",
                List.of(new ToolTrace("check_availability", "Disponibilités vérifiées")),
                "openai/gpt-oss-120b",
                420L));

        mvc.perform(post("/api/assistant/chat").with(jwt().jwt(token -> token.subject(USER)))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"message\":\"Quelle salle libre ?\",\"history\":[]}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.reply").value("La salle Test est libre."))
                .andExpect(jsonPath("$.tools[0].tool").value("check_availability"))
                .andExpect(jsonPath("$.action").doesNotExist());
    }

    @Test
    void rejectsAnonymousQuestions() throws Exception {
        mvc.perform(post("/api/assistant/chat")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"message\":\"Bonjour\"}"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void exposesTheConfigurationStatus() throws Exception {
        when(assistantService.status()).thenReturn(new AssistantStatus(false, "", "Groq"));
        mvc.perform(get("/api/assistant/status").with(jwt().jwt(token -> token.subject(USER))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.configured").value(false));
    }

    @Test
    void returns503WhenTheProviderFails() throws Exception {
        when(assistantService.chat(anyString(), any())).thenThrow(new AssistantException("LLM injoignable."));
        mvc.perform(post("/api/assistant/chat").with(jwt().jwt(token -> token.subject(USER)))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"message\":\"Bonjour\"}"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.message").value("LLM injoignable."));
    }

    @Test
    void returns429WhenRateLimited() throws Exception {
        when(assistantService.chat(anyString(), any())).thenThrow(new AssistantRateLimitException("Trop de questions."));
        mvc.perform(post("/api/assistant/chat").with(jwt().jwt(token -> token.subject(USER)))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"message\":\"Bonjour\"}"))
                .andExpect(status().isTooManyRequests());
    }

    @Test
    void returnsTheProposalToConfirm() throws Exception {
        PendingAction action = new PendingAction("action-1", PendingAction.TYPE_CREATE, 3L, "Salle Test",
                "2030-03-12", "10:30-12:30",
                "Réserver « Salle Test » le mardi 12 mars 2030, de 10:30 à 12:30", "2030-01-01T00:00:00Z");
        when(assistantService.chat(anyString(), any())).thenReturn(new ChatAnswer(
                "Confirmez la proposition pour enregistrer la réservation.",
                List.of(new ToolTrace("prepare_reservation", "Proposition de réservation préparée")),
                "openai/gpt-oss-120b", 900L, action));

        mvc.perform(post("/api/assistant/chat").with(jwt().jwt(token -> token.subject(USER)))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"message\":\"Réserve la salle Test\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.action.id").value("action-1"))
                .andExpect(jsonPath("$.action.type").value("reservation_create"))
                .andExpect(jsonPath("$.action.roomName").value("Salle Test"));
    }

    @Test
    void confirmsAProposalForTheAuthenticatedUser() throws Exception {
        when(actionService.confirm(anyString(), anyString())).thenReturn(new ActionResult(
                PendingAction.TYPE_CREATE, "confirmed", 3L, "Salle Test", "2030-03-12", "10:30-12:30",
                "Réservation confirmée : « Salle Test » le mardi 12 mars 2030, de 10:30 à 12:30."));

        mvc.perform(post("/api/assistant/actions/action-1/confirm").with(jwt().jwt(token -> token.subject(USER))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("confirmed"));
    }

    @Test
    void confirmationRequiresAuthentication() throws Exception {
        mvc.perform(post("/api/assistant/actions/action-1/confirm"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void unknownProposalReturns404() throws Exception {
        when(actionService.confirm(anyString(), anyString()))
                .thenThrow(new AssistantActionNotFoundException("Cette proposition n'existe plus."));

        mvc.perform(post("/api/assistant/actions/inconnue/confirm").with(jwt().jwt(token -> token.subject(USER))))
                .andExpect(status().isNotFound());
    }

    @Test
    void staleProposalReturns409() throws Exception {
        when(actionService.confirm(anyString(), anyString()))
                .thenThrow(new AssistantActionFailedException("Ce créneau est déjà réservé pour cette salle."));

        mvc.perform(post("/api/assistant/actions/action-1/confirm").with(jwt().jwt(token -> token.subject(USER))))
                .andExpect(status().isConflict());
    }

    @Test
    void discardingAProposalReturns204() throws Exception {
        mvc.perform(delete("/api/assistant/actions/action-1").with(jwt().jwt(token -> token.subject(USER))))
                .andExpect(status().isNoContent());
    }
}
