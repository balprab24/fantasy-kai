package com.fantasykai.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.resttestclient.TestRestTemplate;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureTestRestTemplate;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.config.CronTask;
import org.springframework.scheduling.config.ScheduledTaskHolder;
import org.springframework.scheduling.support.CronExpression;
import com.redis.testcontainers.RedisContainer;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * Phase 5 acceptance, in the shape {@code QuerySafetyTests} set: prove the
 * constraint by attempting to violate it, then check what survived.
 *
 * <p>These are the token-lifecycle half. Tenant isolation is
 * {@link com.fantasykai.api.ScoringProfileIsolationTests}, and the rate limit
 * is {@link AuthRateLimitTests}, which needs a Redis of its own.
 */
@Testcontainers
@AutoConfigureTestRestTemplate
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class AuthTests {

    @Container
    @ServiceConnection
    static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer("postgres:16-alpine");

    /**
     * These tests register several users, which is several {@code /auth}
     * requests from one address. The limiter is a real filter in a real chain
     * here, so it needs a real Redis -- and a limit high enough that the class
     * measures what it is about rather than measuring the limiter.
     * {@link AuthRateLimitTests} is where the limit itself is tested.
     */
    @Container
    static final RedisContainer REDIS = new RedisContainer("redis:7-alpine");

    @DynamicPropertySource
    static void redis(DynamicPropertyRegistry registry) {
        registry.add("spring.data.redis.host", REDIS::getHost);
        registry.add("spring.data.redis.port", () -> REDIS.getMappedPort(6379));
        registry.add("fantasykai.auth.login-attempts-per-minute", () -> 1000);
        registry.add("fantasykai.auth.session-requests-per-minute", () -> 1000);
    }

    private static final String PASSWORD = "correct-horse-battery-staple";

    @Autowired
    private TestRestTemplate rest;

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private AuthProperties props;

    @Test
    void registeringStoresAnArgon2idHashAndNeverThePassword() {
        register("argon@example.com");

        String stored = jdbc.queryForObject(
                "SELECT password_hash FROM users WHERE email = ?", String.class, "argon@example.com");

        assertThat(stored)
                .as("Argon2id, not BCrypt and not a digest")
                .startsWith("$argon2id$")
                .doesNotContain(PASSWORD);
    }

    /** citext, so uniqueness is case-insensitive without a LOWER() anywhere in Java. */
    @Test
    void treatsAnEmailAsTheSameAccountWhateverItsCase() {
        register("Case@Example.com");

        ResponseEntity<String> duplicate = post("/api/v1/auth/register",
                body("cAsE@example.COM", PASSWORD));

        assertThat(duplicate.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(duplicate.getHeaders().getContentType())
                .isEqualTo(MediaType.APPLICATION_PROBLEM_JSON);
    }

    /**
     * The same message either way, so nobody can enumerate who has an account.
     */
    @Test
    void refusesAWrongPasswordAndAnUnknownEmailIdentically() {
        register("real@example.com");

        ResponseEntity<String> wrongPassword =
                post("/api/v1/auth/login", body("real@example.com", "not-the-password"));
        ResponseEntity<String> noSuchUser =
                post("/api/v1/auth/login", body("ghost@example.com", PASSWORD));

        assertThat(wrongPassword.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(noSuchUser.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(noSuchUser.getBody())
                .as("an attacker must not be able to tell these apart")
                .isEqualTo(wrongPassword.getBody());
    }

    /**
     * Acceptance 2, and the most important thing in this file.
     *
     * <p>Rotation alone is not a security property; detecting the replay is.
     * A stolen refresh token is only harmless if using it a second time kills
     * every token descended from the same login.
     */
    @Test
    void replayingAConsumedTokenAfterTheOwnerMovedOnRevokesTheWholeFamily() {
        String stolen = refreshCookie(register("replay@example.com"));

        // The legitimate client refreshes twice: the family has moved on, so a
        // copy of the first token can only be someone else's.
        String rotated = refreshCookie(refresh(stolen));
        String rotatedAgain = refreshCookie(refresh(rotated));

        // The thief replays -- inside the grace window, which does not save it.
        assertThat(refresh(stolen).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);

        // ...and the legitimate client's newest token is dead too, because
        // there is no way to tell which of the two parties was the thief.
        assertThat(refresh(rotatedAgain).getStatusCode())
                .as("the whole family is revoked, not just the replayed token")
                .isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(liveTokens("replay@example.com")).isZero();
    }

    /** Outside the window a consumed token is a replay, even if nothing else was used since. */
    @Test
    void replayingAConsumedTokenAfterTheGraceWindowRevokesTheWholeFamily() {
        String stolen = refreshCookie(register("late-replay@example.com"));
        String rotated = refreshCookie(refresh(stolen));

        // The honest refresh happened a minute ago, not a moment ago.
        jdbc.update("""
                UPDATE refresh_tokens SET consumed_at = consumed_at - interval '60 seconds'
                 WHERE user_id = (SELECT id FROM users WHERE email = ?) AND consumed_at IS NOT NULL
                """, "late-replay@example.com");

        assertThat(refresh(stolen).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(refresh(rotated).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(liveTokens("late-replay@example.com")).isZero();
    }

    /**
     * The reload that aborts a refresh after the server rotated: the browser
     * never stored the successor and presents the consumed token again. Before
     * the grace window that revoked the family and signed the member out.
     */
    @Test
    void presentingAJustConsumedTokenAgainIsAReloadNotAThief() {
        String cookie = refreshCookie(register("reload@example.com"));
        assertThat(refresh(cookie).getStatusCode()).isEqualTo(HttpStatus.OK);  // response "lost"

        ResponseEntity<String> again = refresh(cookie);

        assertThat(again.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(refresh(refreshCookie(again)).getStatusCode())
                .as("the reissued token is a working member of the family")
                .isEqualTo(HttpStatus.OK);
    }

    /**
     * Two tabs opened together present one cookie at the same instant. One
     * rotates; the other used to lose the race and revoke the family without a
     * word in the log. Both must come back signed in.
     */
    @Test
    void twoTabsRefreshingAtOnceBothStaySignedIn() throws Exception {
        String cookie = refreshCookie(register("two-tabs@example.com"));

        var pool = java.util.concurrent.Executors.newFixedThreadPool(2);
        try {
            var start = new java.util.concurrent.CountDownLatch(1);
            java.util.concurrent.Callable<ResponseEntity<String>> tab = () -> {
                start.await();
                return refresh(cookie);
            };
            var first = pool.submit(tab);
            var second = pool.submit(tab);
            start.countDown();

            assertThat(first.get().getStatusCode()).isEqualTo(HttpStatus.OK);
            assertThat(second.get().getStatusCode()).isEqualTo(HttpStatus.OK);
            assertThat(refresh(refreshCookie(second.get())).getStatusCode()).isEqualTo(HttpStatus.OK);
        } finally {
            pool.shutdownNow();
        }
    }

    private long liveTokens(String email) {
        return jdbc.queryForObject("""
                SELECT count(*) FROM refresh_tokens t JOIN users u ON u.id = t.user_id
                 WHERE u.email = ? AND t.revoked_at IS NULL AND t.consumed_at IS NULL
                """, Long.class, email);
    }

    @Test
    void rotationIssuesADifferentTokenEveryTime() {
        String first = refreshCookie(register("rotate@example.com"));
        String second = refreshCookie(refresh(first));

        assertThat(second).isNotEqualTo(first);
        assertThat(jdbc.queryForObject("""
                SELECT count(DISTINCT t.family_id) FROM refresh_tokens t
                  JOIN users u ON u.id = t.user_id WHERE u.email = ?
                """, Long.class, "rotate@example.com"))
                .as("a rotation stays in its family; only a login starts a new one")
                .isEqualTo(1L);
    }

    /** The token is never stored in a form that a database dump could replay. */
    @Test
    void storesOnlyAHashOfTheRefreshToken() {
        String issued = refreshCookie(register("hash@example.com"));

        List<String> stored = jdbc.queryForList("SELECT token_hash FROM refresh_tokens", String.class);

        assertThat(stored).isNotEmpty().noneMatch(hash -> hash.contains(issued));
        assertThat(stored.getFirst()).hasSize(64).matches("[0-9a-f]{64}");
    }

    @Test
    void logoutRevokesTheFamilyAndIsIdempotent() {
        String token = refreshCookie(register("bye@example.com"));

        assertThat(logout(token).getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        assertThat(refresh(token).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(logout(token).getStatusCode())
                .as("logging out twice is not an error")
                .isEqualTo(HttpStatus.NO_CONTENT);
    }

    /** Acceptance 5, first half. */
    @Test
    void rejectsAJwtSignedWithTheWrongSecret() {
        String forged = new JwtService(
                new AuthProperties("a-different-key-of-at-least-32-bytes!!", props.accessTokenTtl(),
                        props.refreshTokenTtl(), props.refreshReuseGrace(), 5, 30, List.of("http://localhost:3000")),
                Clock.systemUTC()).issue(1);

        assertThat(getWithToken("/api/v1/scoring-profiles", forged).getStatusCode())
                .isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    /** Acceptance 5, second half: 401, and specifically not 500. */
    @Test
    void rejectsAnExpiredJwtAsUnauthorizedRatherThanAServerError() {
        Clock anHourAgo = Clock.fixed(Instant.now().minus(Duration.ofHours(1)), ZoneId.of("UTC"));
        String stale = new JwtService(props, anHourAgo).issue(1);

        ResponseEntity<String> response = getWithToken("/api/v1/scoring-profiles", stale);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(response.getHeaders().getContentType())
                .as("the filter chain runs before @RestControllerAdvice, so this "
                        + "only holds because an entry point writes problem+json itself")
                .isEqualTo(MediaType.APPLICATION_PROBLEM_JSON);
        assertThat(response.getBody()).contains("expired");
    }

    /** A garbage token is refused rather than quietly treated as logged out. */
    @Test
    void rejectsAMalformedBearerTokenRatherThanIgnoringIt() {
        assertThat(getWithToken("/api/v1/scoring-profiles", "not.a.jwt").getStatusCode())
                .isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    /**
     * The cookie carries the flags that make the access/refresh split worth
     * having. Without HttpOnly the refresh token is readable by any XSS, and
     * the 15-minute access token stops being a mitigation for anything.
     */
    @Test
    void sendsTheRefreshTokenAsAnHttpOnlyStrictlySameSiteCookie() {
        String setCookie = register("cookie@example.com")
                .getHeaders().getFirst(HttpHeaders.SET_COOKIE);

        assertThat(setCookie)
                .contains("HttpOnly")
                .contains("Secure")
                .contains("SameSite=Strict")
                .contains("Path=/api/v1/auth");
    }

    /** The access token goes in the body; the refresh token must not. */
    @Test
    void neverPutsTheRefreshTokenInAResponseBody() {
        ResponseEntity<String> registered = register("body@example.com");
        String cookie = refreshCookie(registered);

        assertThat(registered.getBody()).doesNotContain(cookie).contains("accessToken");
    }

    @Test
    void refusesAPasswordShorterThanTwelveCharacters() {
        ResponseEntity<String> response =
                post("/api/v1/auth/register", body("short@example.com", "hunter2"));

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(response.getHeaders().getContentType())
                .isEqualTo(MediaType.APPLICATION_PROBLEM_JSON);
    }

    // ---- signing up with an address that is taken ------------------------

    /** Postgres writes a broken constraint to its log with the value in it, and nothing ever clears that log. */
    @Test
    void signingUpTwiceLeavesNoAddressInTheDatabasesLog() {
        register("logged-once@example.com");

        assertThat(post("/api/v1/auth/register", body("Logged-Once@example.com", PASSWORD)).getStatusCode())
                .isEqualTo(HttpStatus.CONFLICT);

        // The log is being read, or finding nothing in it would mean nothing.
        jdbc.execute("DO $$ BEGIN RAISE WARNING 'the end of this test'; END $$");
        org.awaitility.Awaitility.await().until(() -> POSTGRES.getLogs().contains("the end of this test"));
        assertThat(POSTGRES.getLogs()).doesNotContainIgnoringCase("logged-once");
    }

    @Test
    void signingUpManyTimesAtTheSameMomentMakesOneAccount() throws Exception {
        List<HttpStatus> answers = atOnce(8, () -> HttpStatus.valueOf(
                post("/api/v1/auth/register", body("same-moment@example.com", PASSWORD)).getStatusCode().value()));

        assertThat(answers).containsOnlyOnce(HttpStatus.CREATED);
        assertThat(answers.stream().filter(HttpStatus.CONFLICT::equals)).hasSize(7);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM users WHERE email = 'same-moment@example.com'", Long.class))
                .isEqualTo(1L);
    }

    /** The narrowest case: the first sign-up has written its row and not committed it. */
    @Test
    void aSecondSignUpWaitsToSeeWhetherTheFirstOneHolds(@Autowired UserRepository users,
            @Autowired PlatformTransactionManager transactions) throws Exception {
        for (boolean holds : List.of(true, false)) {
            String email = "unsettled-" + holds + "@example.com";
            var pool = Executors.newSingleThreadExecutor();
            try {
                Future<ResponseEntity<String>> second = new TransactionTemplate(transactions).execute(first -> {
                    users.create(email, "not-a-hash");
                    var asked = pool.submit(() -> post("/api/v1/auth/register", body(email, PASSWORD)));
                    org.awaitility.Awaitility.await("the second is waiting on the first").until(() -> jdbc.queryForObject(
                            "SELECT count(*) > 0 FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND query LIKE '%INTO users%'",
                            Boolean.class));
                    if (!holds) {
                        first.setRollbackOnly();
                    }
                    return asked;
                });
                assertThat(second.get(10, TimeUnit.SECONDS).getStatusCode())
                        .isEqualTo(holds ? HttpStatus.CONFLICT : HttpStatus.CREATED);
            } finally {
                pool.shutdownNow();
            }
        }
    }

    // ---- sign-ins that have run out ---------------------------------------

    @Test
    void theDailyCleanUpDeletesWhatHasExpiredAndNothingElse(@Autowired ExpiredTokenCleanup cleanup) {
        long member = id(register("clean-up@example.com"), "clean-up@example.com");
        jdbc.update("DELETE FROM refresh_tokens WHERE user_id = ?", member);
        for (String state : List.of("live", "used", "revoked")) {
            for (String ends : List.of("-1 minute", "-40 days", "1 minute", "29 days")) {
                jdbc.update("""
                        INSERT INTO refresh_tokens (user_id, token_hash, family_id, expires_at, consumed_at, revoked_at)
                        VALUES (?, rpad(?, 64, '.'), gen_random_uuid(), now() + ?::interval,
                                CASE WHEN ? = 'used' THEN now() END, CASE WHEN ? = 'revoked' THEN now() END)
                        """, member, state + " " + ends, ends, state, state);
            }
        }

        cleanup.run();

        assertThat(jdbc.queryForList("SELECT rtrim(token_hash, '.') FROM refresh_tokens WHERE user_id = ?", String.class, member))
                .containsExactlyInAnyOrder("live 1 minute", "live 29 days", "used 1 minute", "used 29 days",
                        "revoked 1 minute", "revoked 29 days");
    }

    @Test
    void aStolenSignInIsStillCaughtAfterTheCleanUp(@Autowired ExpiredTokenCleanup cleanup) {
        String stolen = refreshCookie(register("caught@example.com"));
        String newest = refreshCookie(refresh(refreshCookie(refresh(stolen))));

        cleanup.run();

        assertThat(refresh(stolen).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(refresh(newest).getStatusCode()).as("the whole family is out").isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    /** /privacy says 31 days: 30 until one runs out, and one until this runs. */
    @Test
    void theCleanUpRunsOnceADay(@Autowired List<ScheduledTaskHolder> holders) {
        List<String> crons = holders.stream().flatMap(holder -> holder.getScheduledTasks().stream())
                .map(scheduled -> scheduled.getTask())
                .filter(task -> task.toString().contains("ExpiredTokenCleanup"))
                .map(task -> ((CronTask) task).getExpression()).toList();

        assertThat(crons).hasSize(1);
        var day = java.time.ZonedDateTime.of(2027, 1, 1, 0, 0, 0, 0, ZoneId.of("America/New_York"));
        for (int i = 0; i < 366; i++) {
            var run = CronExpression.parse(crons.getFirst()).next(day);
            assertThat(run.toLocalDate()).as("a run on every day of the year").isEqualTo(day.toLocalDate());
            day = day.plusDays(1);
        }
        assertThat(props.refreshTokenTtl()).isEqualTo(Duration.ofDays(30));
    }

    // ---- deleting an account ------------------------------------------------

    @Test
    void deletingAnAccountTakesEverythingOfTheirsAndNothingOfAnybodyElses() {
        long staying = id(register("staying@example.com"), "staying@example.com");
        ResponseEntity<String> here = register("leaving@example.com");
        long leaving = id(here, "leaving@example.com");
        ResponseEntity<String> otherDevice = post("/api/v1/auth/login", body("leaving@example.com", PASSWORD));
        // The same league, as it is when two members are in it.
        league(staying);
        league(leaving);
        Map<String, String> theirs = rowsOf(staying);
        Map<String, String> everybodys = rowsOfNobody();
        assertThat(rowsOf(leaving)).as("something in every table a member can be in").doesNotContainValue("");
        assertThat(theirs).doesNotContainValue("");

        // Naming somebody else changes nothing: whose account it is comes from the token.
        ResponseEntity<String> deleted = deleteAccount(accessToken(here),
                Map.of("password", PASSWORD, "userId", staying, "id", staying, "email", "staying@example.com"));

        assertThat(deleted.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        assertThat(deleted.getHeaders().getFirst(HttpHeaders.SET_COOKIE))
                .startsWith("refresh_token=;").contains("Max-Age=0").contains("Path=/api/v1/auth");
        assertThat(rowsOf(leaving).values()).as("nothing of theirs is left").containsOnly("");
        assertThat(rowsOf(staying)).isEqualTo(theirs);
        assertThat(rowsOfNobody()).isEqualTo(everybodys);

        // Out everywhere, and at once: not in the 15 minutes that the tokens still had.
        for (ResponseEntity<String> device : List.of(here, otherDevice)) {
            assertThat(getWithToken("/api/v1/scoring-profiles", accessToken(device)).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
            assertThat(refresh(refreshCookie(device)).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        }
        assertThat(post("/api/v1/auth/login", body("leaving@example.com", PASSWORD)).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);

        // They can come back, as somebody new.
        assertThat(id(register("leaving@example.com"), "leaving@example.com")).isNotEqualTo(leaving);
    }

    @Test
    void aWrongPasswordDeletesNothing() {
        ResponseEntity<String> member = register("typo@example.com");
        long id = id(member, "typo@example.com");
        league(id);
        Map<String, String> before = rowsOf(id);

        ResponseEntity<String> refused = deleteAccount(accessToken(member), Map.of("password", PASSWORD + "x"));

        assertThat(refused.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(refused.getHeaders().getContentType()).isEqualTo(MediaType.APPLICATION_PROBLEM_JSON);
        assertThat(refused.getHeaders().getFirst(HttpHeaders.SET_COOKIE)).as("still signed in").isNull();
        for (Map<String, Object> nothing : List.<Map<String, Object>>of(Map.of(), Map.of("password", ""), Map.of("password", "x".repeat(129)))) {
            assertThat(deleteAccount(accessToken(member), nothing).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        }
        assertThat(rowsOf(id)).isEqualTo(before);
        assertThat(getWithToken("/api/v1/scoring-profiles", accessToken(member)).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(refresh(refreshCookie(member)).getStatusCode()).isEqualTo(HttpStatus.OK);
    }

    /** The cookie alone is not enough, or another site's page could try it. */
    @Test
    void onlyAMemberWhoIsSignedInCanDelete() {
        ResponseEntity<String> member = register("signed-out@example.com");
        HttpHeaders cookieOnly = new HttpHeaders();
        cookieOnly.setContentType(MediaType.APPLICATION_JSON);
        cookieOnly.add(HttpHeaders.COOKIE, "refresh_token=" + refreshCookie(member));

        assertThat(rest.postForEntity("/api/v1/auth/delete-account",
                new HttpEntity<>(Map.of("password", PASSWORD), cookieOnly), String.class).getStatusCode())
                .isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(deleteAccount("not.a.jwt", Map.of("password", PASSWORD)).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(id(member, "signed-out@example.com")).isPositive();
    }

    /** A 401 would send the site to renew a session that is fine, and then to sign the member out. */
    @Test
    void aDatabaseThatDoesNotAnswerIsNotASignedOutMember(@Autowired JwtService jwt) throws Exception {
        var down = org.mockito.Mockito.mock(UserRepository.class, call -> {
            throw new org.springframework.dao.DataAccessResourceFailureException("down");
        });
        var request = new org.springframework.mock.web.MockHttpServletRequest("GET", "/api/v1/leagues");
        request.addHeader(HttpHeaders.AUTHORIZATION, "Bearer " + jwt.issue(1));
        var response = new org.springframework.mock.web.MockHttpServletResponse();
        var chain = new org.springframework.mock.web.MockFilterChain();

        new JwtAuthFilter(jwt, down).doFilter(request, response, chain);

        assertThat(response.getStatus()).isEqualTo(503);
        assertThat(chain.getRequest()).as("nothing past the filter ran").isNull();
    }

    /**
     * Another tab is halfway through renewing its sign-in when the account goes. It holds its token and next needs the
     * member, so a delete that took the member first would leave each waiting for the other.
     */
    @Test
    void anAccountCanGoWhileASignInIsBeingRenewed(@Autowired PlatformTransactionManager transactions) throws Exception {
        ResponseEntity<String> member = register("renewing@example.com");
        long id = id(member, "renewing@example.com");
        var pool = Executors.newSingleThreadExecutor();
        try {
            Future<ResponseEntity<String>> gone = new TransactionTemplate(transactions).execute(renewal -> {
                jdbc.update("UPDATE refresh_tokens SET consumed_at = now() WHERE user_id = ?", id);
                var asked = pool.submit(() -> deleteAccount(accessToken(member), Map.of("password", PASSWORD)));
                org.awaitility.Awaitility.await("the delete is waiting on the renewal").until(() -> jdbc.queryForObject(
                        "SELECT count(*) > 0 FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND query LIKE 'DELETE FROM %'",
                        Boolean.class));
                jdbc.update("""
                        INSERT INTO refresh_tokens (user_id, token_hash, family_id, expires_at)
                        VALUES (?, repeat('n', 64), gen_random_uuid(), now() + interval '30 days')
                        """, id);
                return asked;
            });
            assertThat(gone.get(10, TimeUnit.SECONDS).getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
            assertThat(rowsOf(id).values()).as("the new sign-in went too").containsOnly("");
        } finally {
            pool.shutdownNow();
        }
    }

    // ---- helpers -------------------------------------------------------

    /** Every table that has a member in it, by name, and this member's rows as text. */
    private Map<String, String> rowsOf(long member) {
        Map<String, String> rows = new LinkedHashMap<>();
        rows.put("users", textOf("users", "id = " + member));
        for (String table : tables(true)) {
            rows.put(table, textOf(table, "user_id = " + member));
        }
        assertThat(rows).hasSizeGreaterThan(8);
        return rows;
    }

    /** Everything else there is: the presets, and every table that has no member in it. */
    private Map<String, String> rowsOfNobody() {
        Map<String, String> rows = new LinkedHashMap<>();
        rows.put("presets", textOf("scoring_profiles", "user_id IS NULL"));
        for (String table : tables(false)) {
            if (!table.equals("users")) {
                rows.put(table, textOf(table, "TRUE"));
            }
        }
        assertThat(rows.get("presets")).isNotEmpty();
        return rows;
    }

    private List<String> tables(boolean ofMembers) {
        return jdbc.queryForList("""
                SELECT c.relname FROM pg_class c
                 WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
                   AND ? = EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attname = 'user_id')
                 ORDER BY 1
                """, String.class, ofMembers);
    }

    private String textOf(String table, String which) {
        return jdbc.queryForObject("SELECT coalesce(string_agg(t::text, chr(10) ORDER BY t::text), '') FROM " + table
                + " t WHERE " + which, String.class);
    }

    /** A league of the member's with something in every table a league has, and the scoring it came with. */
    private void league(long member) {
        jdbc.update("""
                WITH scoring AS (
                    INSERT INTO scoring_profiles (user_id, name, rules, is_preset)
                    VALUES (?, 'Made-up League', '{"version":1,"base":{"rec":1}}', FALSE) RETURNING id, user_id),
                account AS (
                    INSERT INTO league_connections (user_id, platform, external_user_id)
                    SELECT user_id, 'sleeper', '4242' FROM scoring RETURNING id)
                INSERT INTO leagues (user_id, connection_id, platform, external_league_id, season, name, num_teams,
                                     league_type, scoring_profile_id, roster_slots, my_team_external_id, synced_at)
                SELECT s.user_id, a.id, 'sleeper', '777', 2026, 'Made-up League', 2, 'REDRAFT', s.id, '{}', '1', now()
                  FROM scoring s, account a
                """, member);
        for (String sql : List.of(
                "INSERT INTO league_teams (league_id, user_id, external_team_id, name, manager_name) SELECT id, user_id, '1', 'One', 'made_up' FROM leagues WHERE user_id = ?",
                "INSERT INTO league_teams (league_id, user_id, external_team_id, name) SELECT id, user_id, '2', 'Two' FROM leagues WHERE user_id = ?",
                "INSERT INTO league_rosters (league_id, user_id, external_team_id, external_player_id, slot) SELECT id, user_id, '1', '99', 'QB' FROM leagues WHERE user_id = ?",
                "INSERT INTO league_matchups (league_id, user_id, week, external_team_id, opponent_external_team_id) SELECT id, user_id, 1, '1', '2' FROM leagues WHERE user_id = ?",
                "INSERT INTO league_byes (league_id, user_id, week, external_team_id) SELECT id, user_id, 15, '2' FROM leagues WHERE user_id = ?")) {
            assertThat(jdbc.update(sql, member)).isEqualTo(1);
        }
    }

    private long id(ResponseEntity<String> registered, String email) {
        assertThat(registered.getStatusCode().is2xxSuccessful()).isTrue();
        return jdbc.queryForObject("SELECT id FROM users WHERE email = ?", Long.class, email);
    }

    private static String accessToken(ResponseEntity<String> signedIn) {
        return new tools.jackson.databind.json.JsonMapper().readTree(signedIn.getBody()).path("accessToken").asString();
    }

    private ResponseEntity<String> deleteAccount(String token, Map<String, ?> body) {
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(token);
        headers.setContentType(MediaType.APPLICATION_JSON);
        return rest.postForEntity("/api/v1/auth/delete-account", new HttpEntity<>(body, headers), String.class);
    }

    private static <T> List<T> atOnce(int times, Callable<T> what) throws Exception {
        var pool = Executors.newFixedThreadPool(times);
        try {
            var start = new CountDownLatch(1);
            List<Future<T>> asked = IntStream.range(0, times).mapToObj(i -> pool.submit(() -> {
                start.await();
                return what.call();
            })).toList();
            start.countDown();
            List<T> answers = new java.util.ArrayList<>();
            for (Future<T> one : asked) {
                answers.add(one.get(30, TimeUnit.SECONDS));
            }
            return answers;
        } finally {
            pool.shutdownNow();
        }
    }

    private ResponseEntity<String> register(String email) {
        ResponseEntity<String> response = post("/api/v1/auth/register", body(email, PASSWORD));
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        return response;
    }

    private ResponseEntity<String> post(String path, Map<String, String> body) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        return rest.postForEntity(path, new HttpEntity<>(body, headers), String.class);
    }

    private ResponseEntity<String> refresh(String cookie) {
        return withCookie("/api/v1/auth/refresh", cookie);
    }

    private ResponseEntity<String> logout(String cookie) {
        return withCookie("/api/v1/auth/logout", cookie);
    }

    private ResponseEntity<String> withCookie(String path, String cookie) {
        HttpHeaders headers = new HttpHeaders();
        headers.add(HttpHeaders.COOKIE, "refresh_token=" + cookie);
        return rest.exchange(path, HttpMethod.POST, new HttpEntity<>(headers), String.class);
    }

    private ResponseEntity<String> getWithToken(String path, String token) {
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(token);
        return rest.exchange(path, HttpMethod.GET, new HttpEntity<>(headers), String.class);
    }

    private static Map<String, String> body(String email, String password) {
        return Map.of("email", email, "password", password);
    }

    private static String refreshCookie(ResponseEntity<String> response) {
        String header = response.getHeaders().getFirst(HttpHeaders.SET_COOKIE);
        assertThat(header).as("no refresh cookie on the response").isNotNull();
        return header.substring(header.indexOf('=') + 1, header.indexOf(';'));
    }
}
