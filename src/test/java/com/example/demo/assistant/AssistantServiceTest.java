package com.example.demo.assistant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.when;

import com.example.demo.Reservation;
import com.example.demo.ReservationRepository;
import com.example.demo.Room;
import com.example.demo.RoomRepository;
import com.example.demo.assistant.dto.ChatAnswer;
import com.example.demo.assistant.dto.ChatRequest;
import com.example.demo.assistant.dto.ChatTurn;
import com.example.demo.assistant.dto.ToolTrace;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:assistant-service;DB_CLOSE_DELAY=-1",
        "spring.datasource.username=sa",
        "spring.datasource.password="
})
class AssistantServiceTest {

    private static final String USER = "yassine";
    private static final String DATE = "2030-03-12";

    @Autowired
    private AssistantService assistantService;

    @Autowired
    private AssistantTools assistantTools;

    @Autowired
    private AssistantActionService actionService;

    @Autowired
    private RoomRepository rooms;

    @Autowired
    private ReservationRepository reservations;

    @MockBean
    private LlmClient llmClient;

    private Long roomId;

    @BeforeEach
    void setUp() {
        reservations.deleteAll();
        rooms.deleteAll();
        roomId = rooms.save(new Room("Salle Test", 20)).getId();
        when(llmClient.isConfigured()).thenReturn(true);
        when(llmClient.model()).thenReturn("openai/gpt-oss-120b");
    }

    @Test
    void groundsTheAnswerOnRealData() {
        when(llmClient.complete(anyList(), any()))
                .thenReturn(new LlmResponse(null, List.of(new LlmToolCall(
                        "call-1", "check_availability",
                        "{\"date\":\"" + DATE + "\",\"time_slot\":\"10:30\"}"))))
                .thenReturn(new LlmResponse("La salle Test est libre sur ce créneau.", List.of()));

        ChatAnswer answer = assistantService.chat(USER, new ChatRequest("Quelles salles libres ?", List.of()));

        assertThat(answer.reply()).contains("libre");
        assertThat(answer.model()).isEqualTo("openai/gpt-oss-120b");
        assertThat(answer.tools()).extracting(ToolTrace::tool).containsExactly("check_availability");
        assertThat(answer.action()).isNull();
    }

    @Test
    void neverSendsPersonalDataToTheModel() {
        reservations.save(new Reservation(null, roomId, USER, DATE, "10:30-12:30"));
        when(llmClient.complete(anyList(), any()))
                .thenReturn(new LlmResponse(null, List.of(new LlmToolCall("call-me", "my_reservations", "{}"))))
                .thenReturn(new LlmResponse("Vous avez une réservation le 12 mars.", List.of()));

        assistantService.chat(USER, new ChatRequest("Quelles sont mes réservations ?", List.of()));

        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<LlmMessage>> messages = ArgumentCaptor.forClass(List.class);
        org.mockito.Mockito.verify(llmClient, org.mockito.Mockito.times(2)).complete(messages.capture(), any());

        for (List<LlmMessage> round : messages.getAllValues()) {
            for (LlmMessage message : round) {
                String content = message.content() == null ? "" : message.content();
                assertThat(content).doesNotContain(USER);
                assertThat(content).doesNotContain("reservedBy");
            }
        }

        LlmMessage toolResult = messages.getAllValues().get(1).stream()
                .filter(message -> "tool".equals(message.role()))
                .findFirst()
                .orElseThrow();
        assertThat(toolResult.content()).contains("Salle Test").contains("10:30-12:30");
    }

    @Test
    void preparingABookingReturnsAProposalAndWritesNothing() {
        when(llmClient.complete(anyList(), any()))
                .thenReturn(new LlmResponse(null, List.of(new LlmToolCall(
                        "call-prep", "prepare_reservation",
                        "{\"room_id\":" + roomId + ",\"date\":\"" + DATE + "\",\"time_slot\":\"10:30-12:30\"}"))))
                .thenReturn(new LlmResponse("Proposition prête : confirmez pour enregistrer.", List.of()));

        ChatAnswer answer = assistantService.chat(USER, new ChatRequest("Réserve la salle Test", List.of()));

        assertThat(answer.action()).isNotNull();
        assertThat(answer.action().type()).isEqualTo("reservation_create");
        assertThat(answer.action().roomName()).isEqualTo("Salle Test");
        assertThat(answer.tools()).extracting(ToolTrace::tool).contains("prepare_reservation");
        assertThat(reservations.count()).isZero();
    }

    @Test
    void theProposalIdentifierNeverReachesTheModel() {
        when(llmClient.complete(anyList(), any()))
                .thenReturn(new LlmResponse(null, List.of(new LlmToolCall(
                        "call-prep", "prepare_reservation",
                        "{\"room_id\":" + roomId + ",\"date\":\"" + DATE + "\",\"time_slot\":\"10:30-12:30\"}"))))
                .thenReturn(new LlmResponse("Proposition prête.", List.of()));

        ChatAnswer answer = assistantService.chat(USER, new ChatRequest("Réserve la salle Test", List.of()));

        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<LlmMessage>> messages = ArgumentCaptor.forClass(List.class);
        org.mockito.Mockito.verify(llmClient, org.mockito.Mockito.times(2)).complete(messages.capture(), any());

        LlmMessage toolResult = messages.getAllValues().get(1).stream()
                .filter(message -> "tool".equals(message.role()))
                .findFirst()
                .orElseThrow();
        assertThat(toolResult.content())
                .contains("proposition")
                .doesNotContain(answer.action().id())
                .doesNotContain(USER);
    }

    @Test
    void forwardsRecentHistoryToTheModel() {
        when(llmClient.complete(anyList(), any())).thenReturn(new LlmResponse("Réponse courte.", List.of()));

        assistantService.chat(USER, new ChatRequest("Et pour 30 personnes ?", List.of(
                new ChatTurn("user", "Quelle salle pour un cours ?"),
                new ChatTurn("assistant", "La salle Test convient."))));

        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<LlmMessage>> messages = ArgumentCaptor.forClass(List.class);
        org.mockito.Mockito.verify(llmClient).complete(messages.capture(), any());
        assertThat(messages.getValue()).extracting(LlmMessage::role)
                .containsExactly("system", "user", "assistant", "user");
    }

    @Test
    void rejectsEmptyMessage() {
        assertThatThrownBy(() -> assistantService.chat(USER, new ChatRequest("   ", List.of())))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void reportsMissingConfiguration() {
        when(llmClient.isConfigured()).thenReturn(false);
        assertThatThrownBy(() -> assistantService.chat(USER, new ChatRequest("Bonjour", List.of())))
                .isInstanceOf(AssistantException.class)
                .hasMessageContaining("ASSISTANT_LLM_API_KEY");
    }

    @Test
    void limitsRequestsPerUser() {
        when(llmClient.complete(anyList(), any())).thenReturn(new LlmResponse("Ok.", List.of()));
        AssistantService limited = new AssistantService(
                llmClient, assistantTools, actionService, "Africa/Casablanca", 2, 10);

        limited.chat(USER, new ChatRequest("Question 1", List.of()));
        limited.chat(USER, new ChatRequest("Question 2", List.of()));

        assertThatThrownBy(() -> limited.chat(USER, new ChatRequest("Question 3", List.of())))
                .isInstanceOf(AssistantRateLimitException.class);
    }

    @Test
    void prepareToolRefusesAnUnknownRoomWithoutWriting() {
        AssistantContext context = new AssistantContext(USER, actionService);
        String result = assistantTools.execute("prepare_reservation",
                "{\"room_id\":999999,\"date\":\"" + DATE + "\",\"time_slot\":\"10:30-12:30\"}", context);
        assertThat(result).contains("erreur").contains("introuvable");
        assertThat(reservations.count()).isZero();
    }

    @Test
    void availabilitySeparatesFreeAndOccupiedRooms() {
        reservations.save(new Reservation(null, roomId, "autre", DATE, "10:30-12:30"));
        AssistantContext context = new AssistantContext(USER, actionService);

        String busy = assistantTools.execute("check_availability",
                "{\"date\":\"" + DATE + "\",\"time_slot\":\"10:30\"}", context);
        assertThat(busy).contains("Salle Test").contains("salles_occupees");

        String free = assistantTools.execute("check_availability",
                "{\"date\":\"" + DATE + "\",\"time_slot\":\"14:30\"}", context);
        assertThat(free).contains("salles_libres").contains("\"salles_occupees\":[]");

        String invalid = assistantTools.execute("check_availability", "{\"date\":\"demain\"}", context);
        assertThat(invalid).contains("erreur");
    }
}
