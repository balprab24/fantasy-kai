package com.fantasykai.auth;

import java.util.Optional;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

/**
 * The users table, which V1 created and nothing has touched until now.
 *
 * <p>{@code JdbcTemplate} rather than an entity, deliberately: north-star §5a.
 * Every read path in the codebase is already a hand-written query, and two
 * persistence idioms for two small tables is worse than one.
 *
 * <p>{@code email} is {@code CITEXT}, so uniqueness and lookup are already
 * case-insensitive in the database. Do not add {@code LOWER()} here; it would
 * defeat the index and duplicate a guarantee the column type already makes.
 */
@Repository
public class UserRepository {

    private final JdbcTemplate jdbc;

    public UserRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * @throws EmailAlreadyRegisteredException on a duplicate, which is no row back.
     *     The unique constraint decides, not a SELECT beforehand: two sign-ups at the
     *     same moment would both see "free". The second waits here for the first to
     *     commit. {@code DO NOTHING} rather than catching the violation, because
     *     Postgres writes a violation to its log with the address in it.
     */
    public long create(String email, String passwordHash) {
        return jdbc.queryForList("""
                        INSERT INTO users (email, password_hash) VALUES (?, ?)
                        ON CONFLICT (email) DO NOTHING RETURNING id
                        """, Long.class, email, passwordHash)
                .stream().findFirst()
                .orElseThrow(() -> new EmailAlreadyRegisteredException("that email is already registered"));
    }

    public Optional<Credentials> findByEmail(String email) {
        return jdbc.query("SELECT id, password_hash FROM users WHERE email = ?",
                        (rs, n) -> new Credentials(rs.getLong("id"), rs.getString("password_hash")),
                        email)
                .stream().findFirst();
    }

    public Optional<String> passwordHash(long userId) {
        return jdbc.queryForList("SELECT password_hash FROM users WHERE id = ?", String.class, userId)
                .stream().findFirst();
    }

    /** The account and, by {@code ON DELETE CASCADE}, every row that is the member's. */
    public boolean delete(long userId) {
        return jdbc.update("DELETE FROM users WHERE id = ?", userId) == 1;
    }

    public boolean exists(long userId) {
        return Boolean.TRUE.equals(jdbc.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM users WHERE id = ?)", Boolean.class, userId));
    }

    public record Credentials(long userId, String passwordHash) {}
}
