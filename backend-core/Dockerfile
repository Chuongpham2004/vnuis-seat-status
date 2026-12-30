# ---- build ----
FROM maven:3.9-eclipse-temurin-25 AS build
WORKDIR /src
COPY pom.xml .
COPY src ./src
# Not dependency:go-offline: it resolves every optional transitive dependency
# (e.g. flyway -> google-cloud-storage), some only on auth-gated repos -> 401.
# The cache mount keeps ~/.m2 between builds instead.
RUN --mount=type=cache,target=/root/.m2 mvn -q -B -DskipTests package

# ---- run ----
FROM eclipse-temurin:25-jre-alpine
WORKDIR /app
RUN addgroup -S app && adduser -S app -G app
COPY --from=build /src/target/backend-core-*.jar app.jar
USER app
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s --start-period=40s --retries=10 \
  CMD wget -qO- http://localhost:8080/actuator/health || exit 1
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=75", "-jar", "/app/app.jar"]
