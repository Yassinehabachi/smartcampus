# ---- front-end build stage ----
FROM node:20-alpine AS frontend
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

# ---- build stage ----
FROM maven:3.10.0-eclipse-temurin-27 AS build
WORKDIR /build
COPY pom.xml .
RUN mvn -B -q dependency:go-offline --no-transfer-progress
COPY src ./src
# the React app is served by Spring Boot from classpath:/static
COPY --from=frontend /web/dist ./src/main/resources/static
RUN mvn -B -q clean package -DskipTests --no-transfer-progress

# ---- runtime stage ----
FROM eclipse-temurin:25-jre-alpine
# The base image ships its own OS packages, and the ones it currently ships carry HIGH findings
# (busybox CVE-2026-140044, openssl CVE-2026-107494 and CVE-2026-124709). The fixed packages are
# already in the Alpine 3.24 repository, so patch them here instead of waiting for a new base tag.
RUN apk upgrade --no-cache
RUN addgroup -S app && adduser -S app -G app
WORKDIR /app
COPY --from=build /build/target/*.jar app.jar
USER app
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "app.jar"]
