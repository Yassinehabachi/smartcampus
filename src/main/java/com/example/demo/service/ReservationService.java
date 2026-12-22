package com.example.demo.service;

import com.example.demo.Reservation;
import com.example.demo.ReservationRepository;
import com.example.demo.Room;
import com.example.demo.RoomRepository;
import java.time.LocalDate;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * Reservation rules for the API and for the assistant.
 *
 * The booking UI offers four standard slots; the assistant proposes from the same list so that a
 * booking made in the chat is exactly what the UI would have allowed.
 */
@Service
public class ReservationService {

    /** Slots offered by the booking page (front-end constant SLOTS). */
    public static final List<String> STANDARD_SLOTS =
            List.of("08:30-10:30", "10:30-12:30", "14:30-16:30", "16:30-18:30");

    /** A booking that passed every rule but has not been written yet. */
    public record PreparedReservation(
            Long roomId, String roomName, int roomCapacity, String date, String timeSlot) {}

    private final ReservationRepository reservations;
    private final RoomRepository rooms;

    public ReservationService(ReservationRepository reservations, RoomRepository rooms) {
        this.reservations = reservations;
        this.rooms = rooms;
    }

    public List<Reservation> findAll() {
        return reservations.findAll();
    }

    /**
     * Validates a booking without writing anything.
     *
     * @throws ResponseStatusException 400 (date, slot), 404 (unknown room), 409 (slot already taken)
     */
    public PreparedReservation prepare(Long roomId, String date, String timeSlot) {
        return prepare(roomId, date, timeSlot, false);
    }

    /**
     * Same as {@link #prepare(Long, String, String)}, restricted to the slots the booking page
     * offers. The assistant uses it so a booking made in the chat is one the UI would allow.
     */
    public PreparedReservation prepareForAssistant(Long roomId, String date, String timeSlot) {
        return prepare(roomId, date, timeSlot, true);
    }

    private PreparedReservation prepare(Long roomId, String date, String timeSlot, boolean standardSlotsOnly) {
        if (roomId == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "La salle est obligatoire.");
        }
        String normalizedSlot = normalizeSlot(timeSlot);
        if (standardSlotsOnly && !STANDARD_SLOTS.contains(normalizedSlot)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Créneau hors des créneaux proposés : " + String.join(", ", STANDARD_SLOTS) + ".");
        }
        LocalDate day = requireFutureDate(date);
        Room room = rooms.findById(roomId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Salle introuvable."));
        if (isTaken(roomId, day.toString(), normalizedSlot)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Ce créneau est déjà réservé pour cette salle.");
        }
        return new PreparedReservation(
                room.getId(), room.getName(), room.getCapacity(), day.toString(), normalizedSlot);
    }

    /** Creates a booking for the authenticated user. */
    @Transactional
    public Reservation create(String owner, Long roomId, String date, String timeSlot) {
        PreparedReservation prepared = prepare(roomId, date, timeSlot);
        // The availability check in prepare() can be stale: two concurrent requests can both pass
        // it. Lock the room, then check again under the lock before writing. That is what makes
        // "no overlapping booking" true under concurrency.
        rooms.lockById(prepared.roomId());
        if (isTaken(prepared.roomId(), prepared.date(), prepared.timeSlot())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Ce créneau est déjà réservé pour cette salle.");
        }
        return reservations.save(new Reservation(
                null, prepared.roomId(), owner, prepared.date(), prepared.timeSlot()));
    }

    /** The authenticated user's own bookings matching a date and a slot (optionally one room). */
    public List<Reservation> findOwned(String owner, String date, String timeSlot, Long roomId) {
        String normalizedSlot = TimeSlots.normalize(timeSlot);
        String day = TimeSlots.requireDate(date).toString();
        return reservations.findByReservedByIgnoreCase(owner).stream()
                .filter(reservation -> day.equals(reservation.getDate()))
                .filter(reservation -> TimeSlots.sameSlot(reservation.getTimeSlot(), normalizedSlot))
                .filter(reservation -> roomId == null || roomId.equals(reservation.getRoomId()))
                .toList();
    }

    /** Cancels a booking that belongs to the authenticated user. */
    @Transactional
    public void cancelOwned(Long reservationId, String owner) {
        Reservation reservation = reservations.findById(reservationId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Réservation introuvable."));
        if (!owner.equalsIgnoreCase(reservation.getReservedBy())) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN, "Cette réservation appartient à quelqu'un d'autre.");
        }
        reservations.deleteById(reservationId);
    }

    public String roomName(Long roomId) {
        return rooms.findById(roomId).map(Room::getName).orElse("Salle " + roomId);
    }

    private boolean isTaken(Long roomId, String date, String normalizedSlot) {
        for (Reservation existing : reservations.findByRoomIdAndDate(roomId, date)) {
            if (TimeSlots.overlaps(normalizedSlot, existing.getTimeSlot())) {
                return true;
            }
        }
        return false;
    }

    private String normalizeSlot(String timeSlot) {
        try {
            return TimeSlots.normalize(timeSlot);
        } catch (IllegalArgumentException exception) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, exception.getMessage(), exception);
        }
    }

    private LocalDate requireFutureDate(String date) {
        LocalDate day;
        try {
            day = TimeSlots.requireDate(date);
        } catch (IllegalArgumentException exception) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, exception.getMessage(), exception);
        }
        if (day.isBefore(LocalDate.now())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "La date est déjà passée.");
        }
        return day;
    }
}
