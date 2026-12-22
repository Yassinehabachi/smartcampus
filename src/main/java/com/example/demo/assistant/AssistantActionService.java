package com.example.demo.assistant;

import com.example.demo.Reservation;
import com.example.demo.assistant.dto.ActionResult;
import com.example.demo.assistant.dto.PendingAction;
import com.example.demo.service.ReservationService;
import com.example.demo.service.TimeSlots;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

/**
 * Proposals made by the assistant (book a room, cancel one of the user's bookings) and their
 * execution once the user confirms.
 *
 * The model never writes: it prepares a proposal with a readable summary and an opaque id, bound
 * to the account, single-use and valid for ten minutes. The only write happens when the user
 * clicks Confirmer in the interface, and every rule is checked again at that moment.
 */
@Service
public class AssistantActionService {

    private static final Logger log = LoggerFactory.getLogger(AssistantActionService.class);

    /** How long a proposal stays valid. */
    static final Duration TTL = Duration.ofMinutes(10);

    /** Proposals kept per user. */
    static final int MAX_PENDING_PER_USER = 5;

    private static final DateTimeFormatter DAY_FORMAT =
            DateTimeFormatter.ofPattern("EEEE d MMMM yyyy", Locale.FRENCH);

    private record StoredAction(
            String id,
            String userEmail,
            String type,
            Long roomId,
            String roomName,
            String date,
            String timeSlot,
            Long reservationId,
            Instant expiresAt) {
    }

    private final Map<String, StoredAction> pending = new ConcurrentHashMap<>();
    private final ReservationService reservationService;
    private final Clock clock;

    @Autowired
    public AssistantActionService(ReservationService reservationService) {
        this(reservationService, Clock.systemDefaultZone());
    }

    AssistantActionService(ReservationService reservationService, Clock clock) {
        this.reservationService = reservationService;
        this.clock = clock;
    }

    /**
     * Prepares a booking for the authenticated user.
     *
     * @throws IllegalArgumentException when the room, date or slot cannot be booked
     */
    public PendingAction proposeReservation(String userEmail, Long roomId, String date, String timeSlot) {
        ReservationService.PreparedReservation prepared;
        try {
            prepared = reservationService.prepareForAssistant(roomId, date, timeSlot);
        } catch (ResponseStatusException exception) {
            throw new IllegalArgumentException(reason(exception));
        }
        String summary = "Réserver « %s » le %s, de %s à %s".formatted(
                prepared.roomName(),
                dayLabel(prepared.date()),
                TimeSlots.startLabel(prepared.timeSlot()),
                TimeSlots.endLabel(prepared.timeSlot()));
        return store(userEmail, PendingAction.TYPE_CREATE, prepared.roomId(), prepared.roomName(),
                prepared.date(), prepared.timeSlot(), null, summary);
    }

    /**
     * Prepares the cancellation of one of the user's own bookings.
     *
     * @throws IllegalArgumentException when nothing matches, or when several bookings match
     */
    public PendingAction proposeCancellation(String userEmail, String date, String timeSlot, Long roomId) {
        String day;
        String slot;
        try {
            day = TimeSlots.requireDate(date).toString();
            slot = TimeSlots.normalize(timeSlot);
        } catch (IllegalArgumentException exception) {
            throw new IllegalArgumentException(exception.getMessage());
        }

        List<Reservation> matches = reservationService.findOwned(userEmail, day, slot, roomId);
        if (matches.isEmpty()) {
            throw new IllegalArgumentException(
                    "Aucune de vos réservations ne correspond à cette date et à ce créneau.");
        }
        if (matches.size() > 1) {
            String rooms = matches.stream()
                    .map(reservation -> reservationService.roomName(reservation.getRoomId()))
                    .distinct()
                    .collect(Collectors.joining(", "));
            throw new IllegalArgumentException(
                    "Plusieurs de vos réservations correspondent (" + rooms + ") : précisez la salle.");
        }

        Reservation target = matches.get(0);
        String roomName = reservationService.roomName(target.getRoomId());
        String normalizedSlot = TimeSlots.normalize(target.getTimeSlot());
        String summary = "Annuler votre réservation de « %s » le %s, de %s à %s".formatted(
                roomName,
                dayLabel(target.getDate()),
                TimeSlots.startLabel(normalizedSlot),
                TimeSlots.endLabel(normalizedSlot));
        return store(userEmail, PendingAction.TYPE_CANCEL, target.getRoomId(), roomName,
                target.getDate(), normalizedSlot, target.getId(), summary);
    }

    /**
     * Executes a proposal the user confirmed.
     *
     * @throws AssistantActionNotFoundException unknown, expired, already used, or another account's proposal
     * @throws AssistantActionFailedException    the action is no longer possible
     */
    public ActionResult confirm(String userEmail, String actionId) {
        StoredAction action = pending.get(actionId);
        if (action != null && !Instant.now(clock).isBefore(action.expiresAt())) {
            pending.remove(actionId);
            throw new AssistantActionNotFoundException(
                    "Cette proposition a expiré. Demandez-en une nouvelle à l'assistant.");
        }
        if (action == null || !action.userEmail().equalsIgnoreCase(userEmail)) {
            throw new AssistantActionNotFoundException(
                    "Cette proposition n'existe plus. Demandez-en une nouvelle à l'assistant.");
        }
        purgeExpired();
        if (!pending.remove(actionId, action)) {
            throw new AssistantActionNotFoundException(
                    "Cette proposition a déjà été utilisée. Demandez-en une nouvelle à l'assistant.");
        }

        if (PendingAction.TYPE_CREATE.equals(action.type())) {
            Reservation created;
            try {
                created = reservationService.create(userEmail, action.roomId(), action.date(), action.timeSlot());
            } catch (ResponseStatusException exception) {
                throw new AssistantActionFailedException(reason(exception));
            }
            log.info("Booking {} created through the assistant for {} ({} {} {})",
                    created.getId(), userEmail, action.roomName(), created.getDate(), created.getTimeSlot());
            return new ActionResult(PendingAction.TYPE_CREATE, "confirmed", created.getRoomId(),
                    action.roomName(), created.getDate(), created.getTimeSlot(),
                    "Réservation confirmée : « %s » le %s, de %s à %s.".formatted(
                            action.roomName(),
                            dayLabel(created.getDate()),
                            TimeSlots.startLabel(created.getTimeSlot()),
                            TimeSlots.endLabel(created.getTimeSlot())));
        }

        try {
            reservationService.cancelOwned(action.reservationId(), userEmail);
        } catch (ResponseStatusException exception) {
            throw new AssistantActionFailedException(reason(exception));
        }
        log.info("Booking {} cancelled through the assistant for {}", action.reservationId(), userEmail);
        return new ActionResult(PendingAction.TYPE_CANCEL, "confirmed", action.roomId(), action.roomName(),
                action.date(), action.timeSlot(),
                "Annulation confirmée : « %s » le %s, de %s à %s.".formatted(
                        action.roomName(),
                        dayLabel(action.date()),
                        TimeSlots.startLabel(action.timeSlot()),
                        TimeSlots.endLabel(action.timeSlot())));
    }

    /** Drops a proposal (the Annuler button). Silent when it is already gone. */
    public void discard(String userEmail, String actionId) {
        if (actionId == null) {
            return;
        }
        StoredAction action = pending.get(actionId);
        if (action != null && action.userEmail().equalsIgnoreCase(userEmail)) {
            pending.remove(actionId);
        }
    }

    /** Number of proposals waiting for a user (diagnostics and tests). */
    public int pendingCount(String userEmail) {
        purgeExpired();
        return (int) pending.values().stream()
                .filter(action -> action.userEmail().equalsIgnoreCase(userEmail))
                .count();
    }

    private PendingAction store(String userEmail, String type, Long roomId, String roomName,
                                String date, String timeSlot, Long reservationId, String summary) {
        purgeExpired();
        List<StoredAction> existing = pending.values().stream()
                .filter(action -> action.userEmail().equalsIgnoreCase(userEmail))
                .sorted(Comparator.comparing(StoredAction::expiresAt))
                .toList();
        if (existing.size() >= MAX_PENDING_PER_USER) {
            for (int index = 0; index <= existing.size() - MAX_PENDING_PER_USER; index++) {
                pending.remove(existing.get(index).id());
            }
        }

        Instant expiresAt = Instant.now(clock).plus(TTL);
        String id = UUID.randomUUID().toString();
        pending.put(id, new StoredAction(
                id, userEmail, type, roomId, roomName, date, timeSlot, reservationId, expiresAt));
        return new PendingAction(id, type, roomId, roomName, date, timeSlot, summary, expiresAt.toString());
    }

    private void purgeExpired() {
        Instant now = Instant.now(clock);
        pending.entrySet().removeIf(entry -> !now.isBefore(entry.getValue().expiresAt()));
    }

    private static String reason(ResponseStatusException exception) {
        String reason = exception.getReason();
        if (reason != null && !reason.isBlank()) {
            return reason;
        }
        return exception.getStatusCode() == HttpStatus.NOT_FOUND
                ? "Cet élément n'existe plus."
                : "Cette action n'est pas possible.";
    }

    private static String dayLabel(String date) {
        try {
            return LocalDate.parse(date).format(DAY_FORMAT);
        } catch (RuntimeException exception) {
            return date;
        }
    }
}
