package com.example.demo.system.dto;

import java.util.List;

/**
 * Everything the Système page shows, read from the running process itself.
 *
 * Read-only by design: no secrets, no connection string, no key - only what an operator needs to
 * answer "which build is running, is the database reachable, is the assistant configured".
 */
public record SystemStatus(Api api, Database database, Build build, Assistant assistant) {

    /** The running process. */
    public record Api(String status, long uptimeSeconds, String javaVersion, List<String> profiles) {
    }

    /**
     * A real round-trip to the database ({@code SELECT 1}), timed.
     * {@code detail} carries the exception type when the probe fails, never the message:
     * it can contain the JDBC URL and the user name.
     */
    public record Database(String status, long latencyMs, String product, String detail) {
    }

    /** Which artifact is deployed. */
    public record Build(String version, String artifact, String time, String commit) {
    }

    /** The LLM side of the assistant, without the key. */
    public record Assistant(boolean configured, String model) {
    }
}
