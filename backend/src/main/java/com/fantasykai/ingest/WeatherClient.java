package com.fantasykai.ingest;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.Optional;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.springframework.stereotype.Component;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * GETs one JSON document from weather.gov. Free, no key, United States only.
 *
 * <p>The whole exchange is bounded, body included, for {@link NflverseClient}'s reason.
 */
@Component
public class WeatherClient {

    /** An hourly forecast was at most 164 KB over 30 stadiums on 2026-12-24. */
    private static final int MAX_BYTES = 2 * 1024 * 1024;

    private final HttpClient http;
    private final ObjectMapper json;
    private final ForecastProperties props;

    public WeatherClient(ObjectMapper json, ForecastProperties props) {
        this.json = json;
        this.props = props;
        this.http = HttpClient.newBuilder()
                .followRedirects(HttpClient.Redirect.NEVER)
                .connectTimeout(props.timeout())
                .build();
    }

    /** @return empty on a 404: weather.gov does not know the place, or no longer does */
    public Optional<JsonNode> get(String url) {
        // The address can come from an earlier answer. Never follow one off weather.gov, by a
        // redirect either.
        if (!url.startsWith(props.baseUrl() + "/")) {
            throw new IngestException("not a weather.gov address: " + url);
        }
        HttpRequest request = HttpRequest.newBuilder(URI.create(url))
                .header("Accept", "application/geo+json")
                .header("User-Agent", props.userAgent())
                .GET()
                .build();
        CompletableFuture<HttpResponse<byte[]>> pending = http.sendAsync(request,
                HttpResponse.BodyHandlers.limiting(HttpResponse.BodyHandlers.ofByteArray(), MAX_BYTES));
        try {
            HttpResponse<byte[]> response = pending.get(props.timeout().toNanos(), TimeUnit.NANOSECONDS);
            if (response.statusCode() == 404) {
                return Optional.empty();
            }
            if (response.statusCode() != 200) {
                throw new IngestException("GET %s returned %d".formatted(url, response.statusCode()));
            }
            return Optional.of(json.readTree(response.body()));
        } catch (TimeoutException e) {
            pending.cancel(true);
            throw new IngestException("GET %s timed out after %s".formatted(url, props.timeout()), e);
        } catch (ExecutionException e) {
            throw new IngestException("failed reading " + url, e.getCause());
        } catch (JacksonException e) {
            throw new IngestException("failed parsing " + url, e);
        } catch (InterruptedException e) {
            pending.cancel(true);
            Thread.currentThread().interrupt();
            throw new IngestException("interrupted reading " + url, e);
        }
    }
}
