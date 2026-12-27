package com.fantasykai.leagues;

import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;
import tools.jackson.core.JacksonException;
import tools.jackson.core.exc.JacksonIOException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.NullNode;

/**
 * The one way league code reaches another server.
 *
 * <p>Every request URL is built from configuration plus a validated id, but a
 * fetch that can be pointed somewhere is a server-side request forgery waiting
 * for its first bug. So the hosts are an allowlist in code -- not
 * configuration, which is one environment variable from being anything --
 * redirects are refused rather than followed, and a body past the cap is an
 * error rather than a truncation that parses as something else.
 *
 * <p>Logs a host and a status, never a URL: a URL carries a member's
 * username or league id.
 */
@Component
public class LeagueHttp {

    /** Plan S1. Yahoo's hosts are listed now so S5 adds a provider, not a hole. */
    static final Set<String> ALLOWED_HOSTS = Set.of(
            "api.sleeper.app",
            "lm-api-reads.fantasy.espn.com",
            "fantasysports.yahooapis.com",
            "api.login.yahoo.com");

    private static final Logger log = LoggerFactory.getLogger(LeagueHttp.class);

    private final ObjectMapper json;
    private final LeagueProperties props;
    private final Set<String> allowedHosts;
    private final boolean httpsOnly;
    private final HttpClient http;

    @Autowired
    public LeagueHttp(ObjectMapper json, LeagueProperties props) {
        this(json, props, ALLOWED_HOSTS, true);
    }

    /** Tests only: a loopback server needs its own host and plain HTTP. */
    LeagueHttp(ObjectMapper json, LeagueProperties props, Set<String> allowedHosts, boolean httpsOnly) {
        this.json = json;
        this.props = props;
        this.allowedHosts = Set.copyOf(allowedHosts);
        this.httpsOnly = httpsOnly;
        this.http = HttpClient.newBuilder()
                .followRedirects(HttpClient.Redirect.NEVER)
                .connectTimeout(props.timeout())
                .build();
    }

    /**
     * GET a JSON document.
     *
     * @return {@link NullNode} for a 404, an empty body or a literal {@code null} -- Sleeper
     *     answers an unknown user with {@code 200 null} -- so "not there" has one shape
     */
    public JsonNode get(URI uri) {
        return get(uri, props.maxBodyBytes(), body -> json.readTree(body.readAllBytes()));
    }

    /** What to make of a body as it arrives. A {@link JacksonException} is "not JSON", an {@link IOException} "not answering". */
    @FunctionalInterface
    public interface BodyReader {
        JsonNode read(InputStream body) throws IOException;
    }

    /**
     * The same, for a large answer that is mostly things we do not keep: it is never in memory whole unless the reader
     * puts it there.
     */
    public JsonNode get(URI uri, int maxBytes, BodyReader reader) {
        if (uri.getHost() == null || !allowedHosts.contains(uri.getHost())) {
            throw new IllegalArgumentException("host not on the league allowlist: " + uri.getHost());
        }
        if (httpsOnly && !"https".equals(uri.getScheme())) {
            throw new IllegalArgumentException("league requests are https only");
        }
        HttpRequest request = HttpRequest.newBuilder(uri)
                .timeout(props.timeout())
                .header("Accept", "application/json")
                .GET()
                .build();
        try {
            HttpResponse<InputStream> response = http.send(request, HttpResponse.BodyHandlers.ofInputStream());
            try (InputStream body = response.body()) {
                int status = response.statusCode();
                if (status == 404) {
                    return NullNode.getInstance();
                }
                if (status == 429 || status >= 500) {
                    log.warn("league request to {} returned {}", uri.getHost(), status);
                    throw new LeagueUnavailableException("The league platform is not answering right now.");
                }
                if (status != 200) {
                    // 3xx lands here too: a redirect is refused, not followed.
                    log.warn("league request to {} returned {}", uri.getHost(), status);
                    throw new LeagueStatusException(status);
                }
                JsonNode node = reader.read(new Capped(body, maxBytes));
                return node == null || node.isMissingNode() ? NullNode.getInstance() : node;
            }
        } catch (IOException | JacksonIOException e) {
            // Includes HttpTimeoutException, a refused connection and, wrapped by the parser, one that ended half way.
            log.warn("league request to {} failed: {}", uri.getHost(), e.getClass().getSimpleName());
            throw new LeagueUnavailableException("The league platform is not answering right now.", e);
        } catch (JacksonException e) {
            throw new LeagueDataException("The league platform's response was not JSON.", e);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new LeagueUnavailableException("Interrupted while reaching the league platform.", e);
        }
    }

    /** A body up to a size, and past it an error: never a shorter body that parses as something else. */
    private static final class Capped extends InputStream {

        private final InputStream body;
        private long left;

        Capped(InputStream body, int maxBytes) {
            this.body = body;
            this.left = maxBytes;
        }

        @Override
        public int read() throws IOException {
            int next = body.read();
            count(next < 0 ? 0 : 1);
            return next;
        }

        @Override
        public int read(byte[] into, int from, int most) throws IOException {
            int read = body.read(into, from, most);
            count(read);
            return read;
        }

        private void count(int read) {
            left -= Math.max(0, read);
            if (left < 0) {
                throw new LeagueDataException("The league platform's response was too large.");
            }
        }
    }
}
