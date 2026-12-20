# ---- front-end build stage ----
FROM node:20-alpine AS frontend
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

# ---- build stage ----
FROM maven:3.10.2-eclipse-temurin-27 AS build
WORKDIR /build
COPY pom.xml .
# Maven Central sometimes answers 429 (rate limit) to shared CI runner IPs.
# Retry with a growing pause instead of failing the whole pipeline on it.
RUN for i in 1 2 3 4; do \
      mvn -B -q dependency:go-offline --no-transfer-progress && exit 0; \
      echo "dependency:go-offline failed (attempt $i/4), retrying in $((i * 15))s"; \
      sleep $((i * 15)); \
    done; exit 1
COPY src ./src
# the React app is served by Spring Boot from classpath:/static
COPY --from=frontend /web/dist ./src/main/resources/static
RUN for i in 1 2 3 4; do \
      mvn -B -q clean package -DskipTests --no-transfer-progress && exit 0; \
      echo "mvn package failed (attempt $i/4), retrying in $((i * 15))s"; \
      sleep $((i * 15)); \
    done; exit 1

# ---- runtime stage ----
FROM eclipse-temurin:25-jre-alpine
RUN addgroup -S app && adduser -S app -G app
WORKDIR /app
COPY --from=build /build/target/*.jar app.jar
USER app
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "app.jar"]
