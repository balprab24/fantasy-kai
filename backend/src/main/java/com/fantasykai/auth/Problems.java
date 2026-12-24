package com.fantasykai.auth;

import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.http.converter.json.ProblemDetailJacksonMixin;
import tools.jackson.databind.MapperFeature;
import tools.jackson.databind.json.JsonMapper;

/**
 * Writes an RFC 7807 body straight to the response.
 *
 * <p>Needed only on the filter-chain paths, which run outside MVC and so have
 * no message converters to hand. Everything reachable from a controller goes
 * through {@code ApiExceptionHandler} instead.
 */
final class Problems {

    /** As MVC writes one: Spring's mixin leaves out what is absent, and the order is unsorted. */
    private static final JsonMapper MAPPER = JsonMapper.builder()
            .addMixIn(ProblemDetail.class, ProblemDetailJacksonMixin.class)
            .disable(MapperFeature.SORT_PROPERTIES_ALPHABETICALLY)
            .build();

    private Problems() {}

    static void write(HttpServletResponse response, HttpStatus status, String title, String detail)
            throws IOException {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(status, detail);
        problem.setTitle(title);

        response.setStatus(status.value());
        response.setContentType(MediaType.APPLICATION_PROBLEM_JSON_VALUE);
        // Jackson makes the bytes and the response writes them: a client that has gone away stays
        // the IOException Tomcat expects, where Jackson 3 would wrap it in an unchecked one.
        response.getOutputStream().write(MAPPER.writeValueAsBytes(problem));
    }
}
