package com.example.demo;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.Arrays;
import java.util.Map;

/**
 * Login with users from configuration: app.users="name:role,name2:role2", one shared
 * app.users-password (set APP_USERS_PASSWORD in real deployments). Returns an HS256 JWT.
 */
@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final JwtEncoder encoder;
    private final PasswordEncoder passwordEncoder;
    private final String passwordHash;
    private final Map<String, String> roles;

    public AuthController(JwtEncoder encoder, PasswordEncoder passwordEncoder,
                          @Value("${app.users-password}") String password,
                          @Value("${app.users}") String users) {
        this.encoder = encoder;
        this.passwordEncoder = passwordEncoder;
        this.passwordHash = passwordEncoder.encode(password);
        this.roles = new java.util.HashMap<>();
        Arrays.stream(users.split(",")).map(String::trim).filter(u -> !u.isEmpty()).forEach(u -> {
            String[] p = u.split(":");
            roles.put(p[0].toLowerCase(), p.length > 1 ? p[1] : "USER");
        });
    }

    @PostMapping("/login")
    public Map<String, String> login(@RequestBody Map<String, String> body) {
        String user = body.getOrDefault("username", "").trim().toLowerCase();
        String pw = body.getOrDefault("password", "");
        boolean ok = passwordEncoder.matches(pw, passwordHash) && roles.containsKey(user);
        if (!ok) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid credentials");
        }
        Instant now = Instant.now();
        JwtClaimsSet claims = JwtClaimsSet.builder()
                .subject(user).issuedAt(now).expiresAt(now.plusSeconds(8 * 3600))
                .claim("role", roles.get(user)).build();
        String token = encoder.encode(JwtEncoderParameters.from(
                JwsHeader.with(MacAlgorithm.HS256).build(), claims)).getTokenValue();
        return Map.of("token", token, "username", user, "role", roles.get(user));
    }
}
