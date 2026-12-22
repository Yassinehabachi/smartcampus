package com.example.demo;

import com.example.demo.service.ReservationService;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import java.security.Principal;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/reservations")
public class ReservationController {

    private final ReservationService reservationService;
    private final RoomRepository rooms;

    public ReservationController(ReservationService reservationService, RoomRepository rooms) {
        this.reservationService = reservationService;
        this.rooms = rooms;
    }

    @GetMapping
    public List<Reservation> getAllReservations() {
        return reservationService.findAll();
    }

    /**
     * POST /api/reservations — books a room for the authenticated user.
     * The owner always comes from the JWT: a client can no longer book in someone else's name.
     */
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public Reservation createReservation(@RequestBody Map<String, Object> body, Principal principal) {
        Long roomId = number(body.get("roomId"));
        String date = text(body.get("date"));
        String timeSlot = text(body.get("timeSlot"));
        if (roomId == null || !rooms.existsById(roomId)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unknown roomId");
        }
        return reservationService.create(principal.getName(), roomId, date, timeSlot);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteReservation(@PathVariable Long id, Principal principal) {
        reservationService.cancelOwned(id, principal.getName());
    }

    private static Long number(Object value) {
        if (value instanceof Number number) {
            return number.longValue();
        }
        if (value instanceof String text && !text.isBlank()) {
            try {
                return Long.parseLong(text.trim());
            } catch (NumberFormatException exception) {
                return null;
            }
        }
        return null;
    }

    private static String text(Object value) {
        return value instanceof String text ? text : null;
    }
}
