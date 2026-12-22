package com.example.demo.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.example.demo.ReservationRepository;
import com.example.demo.Room;
import com.example.demo.RoomRepository;
import com.example.demo.assistant.AssistantActionFailedException;
import com.example.demo.assistant.AssistantActionNotFoundException;
import com.example.demo.assistant.AssistantActionService;
import com.example.demo.assistant.dto.PendingAction;
import io.zonky.test.db.postgres.embedded.EmbeddedPostgres;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.web.server.ResponseStatusException;

/**
 * Real concurrency, against PostgreSQL (not H2): two simultaneous confirmations must never produce
 * two overlapping bookings, and one proposal can only be confirmed once.
 *
 * PostgreSQL is started by the test itself (embedded-postgres), so nothing has to be installed.
 */
@SpringBootTest(properties = {
        "spring.jpa.hibernate.ddl-auto=update",
        "assistant.rate-limit.requests=1000"
})
class ConcurrentBookingPostgresTest {

    private static final int THREADS = 8;
    private static final int ROUNDS = 5;

    private static final EmbeddedPostgres POSTGRES;
    private static final String JDBC_URL;

    static {
        try {
            POSTGRES = EmbeddedPostgres.builder().setPort(0).start();
            JDBC_URL = POSTGRES.getJdbcUrl("postgres", "postgres");
        } catch (Exception exception) {
            throw new IllegalStateException("Embedded PostgreSQL unavailable", exception);
        }
    }

    @DynamicPropertySource
    static void datasource(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> JDBC_URL);
        registry.add("spring.datasource.username", () -> "postgres");
        registry.add("spring.datasource.password", () -> "");
        registry.add("spring.datasource.driver-class-name", () -> "org.postgresql.Driver");
    }

    @AfterAll
    static void stopPostgres() throws Exception {
        POSTGRES.close();
    }

    @Autowired
    private ReservationService reservationService;

    @Autowired
    private AssistantActionService actionService;

    @Autowired
    private ReservationRepository reservations;

    @Autowired
    private RoomRepository rooms;

    private Long roomId;

    @BeforeEach
    void setUp() {
        reservations.deleteAll();
        rooms.deleteAll();
        roomId = rooms.save(new Room("Salle Concurrence", 25)).getId();
    }

    @Test
    void overlappingBookingsFiredTogetherCreateExactlyOneBooking() throws Exception {
        // Every slot contains 11:00-11:30, so any two of them overlap: only one can be accepted.
        List<String> slots = List.of(
                "10:00-12:00", "11:00-13:00", "10:30-12:30", "11:15-12:45",
                "10:45-11:45", "11:00-11:30", "10:00-11:30", "11:00-13:00");

        for (int round = 0; round < ROUNDS; round++) {
            reservations.deleteAll();
            String date = "2030-06-" + (14 + round);
            AtomicInteger created = new AtomicInteger();

            race(THREADS, index -> {
                try {
                    reservationService.create("etudiant" + index, roomId, date, slots.get(index));
                    created.incrementAndGet();
                } catch (ResponseStatusException expected) {
                    // loser: the slot was just taken
                }
            });

            long rows = reservations.findAll().stream().filter(r -> date.equals(r.getDate())).count();
            assertThat(created.get()).as("accepted bookings, round %s", round).isEqualTo(1);
            assertThat(rows).as("rows actually written, round %s", round).isEqualTo(1);
        }
    }

    @Test
    void theSameProposalConfirmedConcurrentlyCreatesOneBooking() throws Exception {
        String date = "2030-08-03";
        PendingAction action = actionService.proposeReservation("yassine", roomId, date, "14:30-16:30");
        AtomicInteger confirmed = new AtomicInteger();
        AtomicInteger refused = new AtomicInteger();

        race(THREADS, index -> {
            try {
                actionService.confirm("yassine", action.id());
                confirmed.incrementAndGet();
            } catch (AssistantActionNotFoundException expected) {
                refused.incrementAndGet();
            }
        });

        long rows = reservations.findAll().stream().filter(r -> date.equals(r.getDate())).count();
        assertThat(confirmed.get()).isEqualTo(1);
        assertThat(refused.get()).isEqualTo(THREADS - 1);
        assertThat(rows).isEqualTo(1);
    }

    @Test
    void aProposalLosesAgainstASimultaneousBookingOfTheSameSlot() throws Exception {
        String date = "2030-09-07";
        PendingAction action = actionService.proposeReservation("yassine", roomId, date, "10:30-12:30");
        AtomicInteger confirmed = new AtomicInteger();
        AtomicInteger bookedDirectly = new AtomicInteger();

        race(2, index -> {
            if (index == 0) {
                try {
                    actionService.confirm("yassine", action.id());
                    confirmed.incrementAndGet();
                } catch (AssistantActionFailedException expected) {
                    // loser: the slot was taken by the direct booking
                }
            } else {
                try {
                    // overlaps the proposal's slot 10:30-12:30
                    reservationService.create("mouad", roomId, date, "11:00-13:00");
                    bookedDirectly.incrementAndGet();
                } catch (ResponseStatusException expected) {
                    // loser: the assistant's confirmation got there first
                }
            }
        });

        long rows = reservations.findAll().stream().filter(r -> date.equals(r.getDate())).count();
        assertThat(rows).as("exactly one booking may exist").isEqualTo(1);
        assertThat(confirmed.get() + bookedDirectly.get())
                .as("exactly one of the two requests may win")
                .isEqualTo(1);
    }

    /** Runs {@code threads} tasks that start together (barrier). */
    private void race(int threads, ThrowingIntFunction task) throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(threads);
        CyclicBarrier barrier = new CyclicBarrier(threads);
        try {
            List<Callable<Void>> tasks = new ArrayList<>();
            for (int index = 0; index < threads; index++) {
                int position = index;
                tasks.add(() -> {
                    barrier.await(10, TimeUnit.SECONDS);
                    task.run(position);
                    return null;
                });
            }
            for (Future<Void> future : pool.invokeAll(tasks)) {
                future.get(30, TimeUnit.SECONDS);
            }
        } finally {
            pool.shutdownNow();
        }
    }

    @FunctionalInterface
    private interface ThrowingIntFunction {
        void run(int index) throws Exception;
    }
}
