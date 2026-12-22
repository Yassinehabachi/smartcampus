package com.example.demo;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import java.util.List;

@Repository
public interface ReservationRepository extends JpaRepository<Reservation, Long> {
    List<Reservation> findByRoomId(Long roomId);

    List<Reservation> findByRoomIdAndDate(Long roomId, String date);

    List<Reservation> findByReservedByIgnoreCase(String reservedBy);
}
