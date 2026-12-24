package com.fantasykai.ingest;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.springframework.stereotype.Component;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * GETs one JSON document from Sleeper's public API. No auth; free for non-commercial use.
 *
 * <p>The whole exchange is bounded, body included, for {@link NflverseClient}'s reason: a request
 * timeout stops counting once the headers arrive. It matters more here, because the
 * scheduled pulls share two threads, and Sleeper bodies that stalled for good would soon stop
 * tomorrow's nflverse pull too.
 */
@Component
public class SleeperClient {

    /** The player file was 14.7 MB on 2026-12-23. */
    private static final int MAX_BYTES = 32 * 1024 * 1024;

    private final HttpClient http;
    private final ObjectMapper json;
    private final IngestProperties props;

    public SleeperClient(ObjectMapper json, IngestProperties props) {
        this.json = json;
        this.props = props;
        this.http = HttpClient.newBuilder()
                .followRedirects(HttpClient.Redirect.NORMAL)
                .connectTimeout(Duration.ofSeconds(20))
                .build();
    }

    /** @param path from the API root, starting with a slash */
    public JsonNode get(String path) {
        URI uri = URI.create(props.sleeperBaseUrl() + path);
        HttpRequest request = HttpRequest.newBuilder(uri).header("Accept", "application/json").GET().build();
        CompletableFuture<HttpResponse<byte[]>> pending = http.sendAsync(request,
                HttpResponse.BodyHandlers.limiting(HttpResponse.BodyHandlers.ofByteArray(), MAX_BYTES));
        try {
            HttpResponse<byte[]> response = pending.get(props.fetchTimeout().toNanos(), TimeUnit.NANOSECONDS);
            if (response.statusCode() != 200) {
                throw new IngestException("GET %s returned %d".formatted(uri, response.statusCode()));
            }
            return json.readTree(response.body());
        } catch (TimeoutException e) {
            pending.cancel(true);
            throw new IngestException("GET %s timed out after %s".formatted(uri, props.fetchTimeout()), e);
        } catch (ExecutionException e) {
            throw new IngestException("failed reading " + uri, e.getCause());
        } catch (JacksonException e) {
            throw new IngestException("failed parsing " + uri, e);
        } catch (InterruptedException e) {
            pending.cancel(true);
            Thread.currentThread().interrupt();
            throw new IngestException("interrupted reading " + uri, e);
        }
    }
}
