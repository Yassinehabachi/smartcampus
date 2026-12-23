package com.example.demo.system;

import com.example.demo.assistant.AssistantService;
import com.example.demo.assistant.dto.AssistantStatus;
import com.example.demo.system.dto.SystemStatus;
import java.lang.management.ManagementFactory;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.List;
import javax.sql.DataSource;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.info.BuildProperties;
import org.springframework.core.env.Environment;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Runtime facts for the Système page: API uptime, a real database round-trip, the build that is
 * deployed, and whether the assistant has a key.
 *
 * Authenticated like every other {@code /api/**} route. Nothing here writes, and nothing here
 * returns a secret: the page is meant to be shown, in a demo or an interview.
 */
@RestController
@RequestMapping("/api/system")
public class SystemStatusController {

    private static final String PROBE = "SELECT 1";

    private final DataSource dataSource;
    private final Environment environment;
    private final AssistantService assistantService;
    private final ObjectProvider<BuildProperties> buildProperties;
    private final String commit;

    public SystemStatusController(
            DataSource dataSource,
            Environment environment,
            AssistantService assistantService,
            ObjectProvider<BuildProperties> buildProperties,
            @Value("${app.build.commit:${GIT_COMMIT:local}}") String commit) {
        this.dataSource = dataSource;
        this.environment = environment;
        this.assistantService = assistantService;
        this.buildProperties = buildProperties;
        this.commit = commit;
    }

    @GetMapping("/status")
    public SystemStatus status() {
        AssistantStatus assistant = assistantService.status();
        return new SystemStatus(
                api(),
                database(),
                build(),
                new SystemStatus.Assistant(assistant.configured(), assistant.model()));
    }

    private SystemStatus.Api api() {
        return new SystemStatus.Api(
                "UP",
                ManagementFactory.getRuntimeMXBean().getUptime() / 1000L,
                System.getProperty("java.version", "inconnu"),
                List.of(environment.getActiveProfiles()));
    }

    /** Opens a connection and runs SELECT 1, so the latency is a real round-trip, not a cached flag. */
    private SystemStatus.Database database() {
        long started = System.nanoTime();
        try (Connection connection = dataSource.getConnection()) {
            try (Statement statement = connection.createStatement();
                 ResultSet result = statement.executeQuery(PROBE)) {
                result.next();
            }
            long latency = (System.nanoTime() - started) / 1_000_000L;
            String product = connection.getMetaData().getDatabaseProductName()
                    + " " + connection.getMetaData().getDatabaseProductVersion();
            return new SystemStatus.Database("UP", latency, product, null);
        } catch (SQLException failure) {
            long latency = (System.nanoTime() - started) / 1_000_000L;
            return new SystemStatus.Database("DOWN", latency, "inconnu", failure.getClass().getSimpleName());
        }
    }

    private SystemStatus.Build build() {
        BuildProperties properties = buildProperties.getIfAvailable();
        if (properties == null) {
            return new SystemStatus.Build("dev", "smartcampus", null, commit);
        }
        return new SystemStatus.Build(
                properties.getVersion(),
                properties.getArtifact(),
                properties.getTime() == null ? null : properties.getTime().toString(),
                commit);
    }
}
