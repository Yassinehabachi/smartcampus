package com.example.demo.assistant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.example.demo.Reservation;
import com.example.demo.ReservationRepository;
import com.example.demo.Room;
import com.example.demo.RoomRepository;
import com.example.demo.assistant.dto.ActionResult;
import com.example.demo.assistant.dto.PendingAction;
import com.example.demo.service.ReservationService;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;

/**
 * Assistant proposals: nothing is written before the user confirms, and confirming re-checks the
 * rules, the owner and single use.
 */
@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:assistant-actions;DB_CLOSE_DELAY=-1",
        "spring.datasource.username=sa",
        "spring.datasource.password="
})
class AssistantActionServiceTest {

    private static final String USER = "yassine";
    private static final String OTHER = "mouad";
    private static final String DATE = "2030-03-12";

    @Autowired
    private AssistantActionService actionService;

    @Autowired
    private ReservationService reservationService;

    @Autowired
    private ReservationRepository reservations;

    @Autowired
    private RoomRepository rooms;

    private Long roomId;
    private Long secondRoomId;

    @BeforeEach
    void setUp() {
        reservations.deleteAll();
        rooms.deleteAll();
        roomId = rooms.save(new Room("Salle Test", 20)).getId();
        secondRoomId = rooms.save(new Room("Salle Deux", 40)).getId();
    }

    @Test
    void proposingABookingWritesNothing() {
        PendingAction action = actionService.proposeReservation(USER, roomId, DATE, "10h30-12h30");

        assertThat(action.type()).isEqualTo(PendingAction.TYPE_CREATE);
        assertThat(action.roomName()).isEqualTo("Salle Test");
        assertThat(action.timeSlot()).isEqualTo("10:30-12:30");
        assertThat(action.summary()).contains("Réserver").contains("10:30").contains("12:30");
        assertThat(reservations.count()).isZero();
    }

    @Test
    void confirmingCreatesTheBookingOnce() {
        PendingAction action = actionService.proposeReservation(USER, roomId, DATE, "08:30-10:30");

        ActionResult result = actionService.confirm(USER, action.id());

        assertThat(result.status()).isEqualTo("confirmed");
        assertThat(result.message()).contains("Réservation confirmée").contains("Salle Test");
        assertThat(reservations.count()).isEqualTo(1);
        assertThat(reservations.findAll().get(0).getReservedBy()).isEqualTo(USER);

        assertThatThrownBy(() -> actionService.confirm(USER, action.id()))
                .isInstanceOf(AssistantActionNotFoundException.class);
        assertThat(reservations.count()).isEqualTo(1);
    }

    @Test
    void anotherUserCannotConfirmSomebodyElsesProposal() {
        PendingAction action = actionService.proposeReservation(USER, roomId, DATE, "08:30-10:30");

        assertThatThrownBy(() -> actionService.confirm(OTHER, action.id()))
                .isInstanceOf(AssistantActionNotFoundException.class);
        assertThat(reservations.count()).isZero();
    }

    @Test
    void confirmingFailsWhenTheSlotWasTakenInBetween() {
        PendingAction action = actionService.proposeReservation(USER, roomId, DATE, "10:30-12:30");
        reservations.save(new Reservation(null, roomId, OTHER, DATE, "11:00-13:00"));

        assertThatThrownBy(() -> actionService.confirm(USER, action.id()))
                .isInstanceOf(AssistantActionFailedException.class)
                .hasMessageContaining("déjà réservé");
        assertThat(reservations.count()).isEqualTo(1);
    }

    @Test
    void discardingAProposalMakesItUnusable() {
        PendingAction action = actionService.proposeReservation(USER, roomId, DATE, "10:30-12:30");

        actionService.discard(USER, action.id());

        assertThatThrownBy(() -> actionService.confirm(USER, action.id()))
                .isInstanceOf(AssistantActionNotFoundException.class);
    }

    @Test
    void expiredProposalIsRejected() {
        MutableClock clock = new MutableClock(Instant.parse("2026-12-22T10:00:00Z"));
        AssistantActionService expiring = new AssistantActionService(reservationService, clock);

        PendingAction action = expiring.proposeReservation(USER, roomId, DATE, "10:30-12:30");
        clock.advance(Duration.ofMinutes(11));

        assertThatThrownBy(() -> expiring.confirm(USER, action.id()))
                .isInstanceOf(AssistantActionNotFoundException.class)
                .hasMessageContaining("expiré");
        assertThat(reservations.count()).isZero();
    }

    @Test
    void onlyTheStandardSlotsAreProposed() {
        assertThatThrownBy(() -> actionService.proposeReservation(USER, roomId, DATE, "13:00-15:00"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("créneaux proposés");
    }

    @Test
    void proposingABookingRejectsInvalidInput() {
        assertThatThrownBy(() -> actionService.proposeReservation(USER, roomId, "2020-01-01", "10:30-12:30"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("passée");
        assertThatThrownBy(() -> actionService.proposeReservation(USER, 999_999L, DATE, "10:30-12:30"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("introuvable");
        assertThatThrownBy(() -> actionService.proposeReservation(USER, roomId, DATE, "12:30-10:30"))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> actionService.proposeReservation(USER, null, DATE, "10:30-12:30"))
                .isInstanceOf(IllegalArgumentException.class);
        assertThat(reservations.count()).isZero();
    }

    @Test
    void cancellationOnlySeesTheOwnersBookings() {
        reservations.save(new Reservation(null, roomId, OTHER, DATE, "10:30-12:30"));

        assertThatThrownBy(() -> actionService.proposeCancellation(USER, DATE, "10:30-12:30", null))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("Aucune de vos réservations");
    }

    @Test
    void cancellingAnOwnBookingDeletesItAfterConfirmation() {
        reservations.save(new Reservation(null, roomId, USER, DATE, "10:30-12:30"));

        PendingAction action = actionService.proposeCancellation(USER, DATE, "10h30-12h30", null);
        assertThat(action.type()).isEqualTo(PendingAction.TYPE_CANCEL);
        assertThat(action.summary()).contains("Annuler");
        assertThat(reservations.count()).isEqualTo(1);

        ActionResult result = actionService.confirm(USER, action.id());

        assertThat(result.message()).contains("Annulation confirmée");
        assertThat(reservations.count()).isZero();
    }

    @Test
    void ambiguousCancellationAsksForTheRoom() {
        reservations.save(new Reservation(null, roomId, USER, DATE, "10:30-12:30"));
        reservations.save(new Reservation(null, secondRoomId, USER, DATE, "10:30-12:30"));

        assertThatThrownBy(() -> actionService.proposeCancellation(USER, DATE, "10:30-12:30", null))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("Salle Test")
                .hasMessageContaining("Salle Deux");

        PendingAction action = actionService.proposeCancellation(USER, DATE, "10:30-12:30", secondRoomId);
        assertThat(action.roomName()).isEqualTo("Salle Deux");
    }

    /** Clock advanced by hand, to test expiry without waiting ten minutes. */
    private static final class MutableClock extends Clock {
        private Instant instant;

        private MutableClock(Instant instant) {
            this.instant = instant;
        }

        private void advance(Duration duration) {
            instant = instant.plus(duration);
        }

        @Override
        public ZoneId getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(ZoneId zone) {
            return this;
        }

        @Override
        public Instant instant() {
            return instant;
        }
    }
}
