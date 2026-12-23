package com.example.demo.system;

import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.example.demo.assistant.AssistantService;
import com.example.demo.assistant.dto.AssistantStatus;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:system-status;DB_CLOSE_DELAY=-1",
        "spring.datasource.username=sa",
        "spring.datasource.password="
})
@AutoConfigureMockMvc
class SystemStatusControllerTest {

    @Autowired
    private MockMvc mvc;

    @MockBean
    private AssistantService assistantService;

    @Test
    void reportsTheApiTheDatabaseAndTheBuildToAnAuthenticatedUser() throws Exception {
        when(assistantService.status()).thenReturn(new AssistantStatus(true, "openai/gpt-oss-120b", "Groq"));

        mvc.perform(get("/api/system/status").with(jwt().jwt(token -> token.subject("yassine"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.api.status").value("UP"))
                .andExpect(jsonPath("$.api.uptimeSeconds").isNumber())
                .andExpect(jsonPath("$.api.javaVersion").isNotEmpty())
                .andExpect(jsonPath("$.database.status").value("UP"))
                .andExpect(jsonPath("$.database.latencyMs").isNumber())
                .andExpect(jsonPath("$.database.product").isNotEmpty())
                .andExpect(jsonPath("$.build.version").isNotEmpty())
                .andExpect(jsonPath("$.build.commit").isNotEmpty())
                .andExpect(jsonPath("$.assistant.configured").value(true))
                .andExpect(jsonPath("$.assistant.model").value("openai/gpt-oss-120b"));
    }

    @Test
    void refusesAnonymousCallersLikeEveryOtherApiRoute() throws Exception {
        mvc.perform(get("/api/system/status")).andExpect(status().isUnauthorized());
    }
}
