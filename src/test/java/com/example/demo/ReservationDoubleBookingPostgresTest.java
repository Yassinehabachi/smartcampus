package com.example.demo;

import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The double-booking rule against a real PostgreSQL: Flyway has to build the schema and Hibernate
 * has to validate it (ddl-auto=validate), then the API has to answer 201, 409 and 201 for the
 * same room and date on the same slot twice and then on another slot.
 *
 * <p>disabledWithoutDocker: the class is skipped when no Docker daemon is reachable, so a plain
 * {@code mvn test} on a machine without Docker still passes. The GitHub Actions runner has Docker,
 * so CI does run it.
 */
@Testcontainers(disabledWithoutDocker = true)
@SpringBootTest
@AutoConfigureMockMvc
class ReservationDoubleBookingPostgresTest {

    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine");

    @DynamicPropertySource
    static void postgresProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
        registry.add("spring.datasource.username", POSTGRES::getUsername);
        registry.add("spring.datasource.password", POSTGRES::getPassword);
    }

    @Autowired
    MockMvc mvc;

    @Test
    void sameRoomDateAndSlotIsRejectedWith409AndAnotherSlotIsAccepted() throws Exception {
        String created = mvc.perform(post("/api/rooms").with(jwt())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Salle Postgres\",\"capacity\":30}"))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        int roomId = JsonPath.read(created, "$.id");

        String morning = reservation(roomId, "2031-05-05", "08:30-10:30");
        String afternoon = reservation(roomId, "2031-05-05", "14:00-16:00");

        mvc.perform(post("/api/reservations").with(jwt())
                        .contentType(MediaType.APPLICATION_JSON).content(morning))
                .andExpect(status().isCreated());

        mvc.perform(post("/api/reservations").with(jwt())
                        .contentType(MediaType.APPLICATION_JSON).content(morning))
                .andExpect(status().isConflict());

        mvc.perform(post("/api/reservations").with(jwt())
                        .contentType(MediaType.APPLICATION_JSON).content(afternoon))
                .andExpect(status().isCreated());
    }

    private static String reservation(int roomId, String date, String timeSlot) {
        return "{\"roomId\":" + roomId + ",\"reservedBy\":\"Test\",\"date\":\"" + date
                + "\",\"timeSlot\":\"" + timeSlot + "\"}";
    }
}
