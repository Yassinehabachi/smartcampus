package com.example.demo;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import java.util.List;

@RestController
@RequestMapping("/api/reservations")
public class ReservationController {

    private final ReservationRepository reservations;
    private final RoomRepository rooms;

    public ReservationController(ReservationRepository reservations, RoomRepository rooms) {
        this.reservations = reservations;
        this.rooms = rooms;
    }

    @GetMapping
    public List<Reservation> getAllReservations() {
        return reservations.findAll();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public Reservation createReservation(@RequestBody Reservation res) {
        if (res.getRoomId() == null || !rooms.existsById(res.getRoomId())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unknown roomId");
        }
        if (res.getDate() == null || res.getTimeSlot() == null || res.getReservedBy() == null
                || res.getReservedBy().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "date, timeSlot and reservedBy are required");
        }
        boolean taken = reservations.findByRoomId(res.getRoomId()).stream()
                .anyMatch(r -> res.getDate().equals(r.getDate()) && res.getTimeSlot().equals(r.getTimeSlot()));
        if (taken) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Room already reserved for this slot");
        }
        res.setId(null);
        return reservations.save(res);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteReservation(@PathVariable Long id) {
        if (!reservations.existsById(id)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Reservation not found");
        }
        reservations.deleteById(id);
    }
}
