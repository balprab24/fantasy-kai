package com.fantasykai.auth;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.List;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.authentication.WebAuthenticationDetailsSource;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Reads {@code Authorization: Bearer} into the security context.
 *
 * <p>A request with no token passes straight through unauthenticated. That is
 * not a hole: the chain decides what unauthenticated may reach, and the read
 * endpoints are deliberately public (north-star §5b). Rejecting here instead
 * would make every public endpoint require a token.
 *
 * <p>A request with a <em>bad</em> token is different, and is rejected rather
 * than downgraded to anonymous. Silently ignoring an expired token would serve
 * a logged-out-looking page to someone who believes they are logged in, and
 * would hide the moment a refresh is due.
 *
 * <p>So is one whose account is gone. A token is good for 15 minutes by itself, and a member who deletes their
 * account is signed out everywhere at once, so each request asks whether the account is still there: one lookup
 * by primary key.
 */
@Component
public class JwtAuthFilter extends OncePerRequestFilter {

    private final JwtService jwt;
    private final UserRepository users;

    public JwtAuthFilter(JwtService jwt, UserRepository users) {
        this.jwt = jwt;
        this.users = users;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
            FilterChain chain) throws ServletException, IOException {
        String header = request.getHeader("Authorization");
        if (header == null || !header.startsWith("Bearer ")) {
            chain.doFilter(request, response);
            return;
        }

        long userId;
        try {
            userId = jwt.verify(header.substring("Bearer ".length()));
            if (!users.exists(userId)) {
                throw new InvalidTokenException("that account no longer exists");
            }
        } catch (InvalidTokenException e) {
            // Hand it to the entry point, which renders problem+json. Throwing
            // from a filter would escape @RestControllerAdvice and produce an
            // HTML error page.
            SecurityContextHolder.clearContext();
            request.setAttribute(ProblemAuthenticationEntryPoint.REASON, e.getMessage());
            response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
            new ProblemAuthenticationEntryPoint().commence(request, response, null);
            return;
        } catch (DataAccessException e) {
            // Nobody can say whether the account is there. Not a 401: that would end a session that is fine.
            logger.error("could not look up the account, refusing " + request.getRequestURI(), e);
            Problems.write(response, HttpStatus.SERVICE_UNAVAILABLE, "Service unavailable", "Please try again shortly.");
            return;
        }

        var authentication = new UsernamePasswordAuthenticationToken(
                userId, null, List.of());
        authentication.setDetails(new WebAuthenticationDetailsSource().buildDetails(request));
        SecurityContextHolder.getContext().setAuthentication(authentication);
        chain.doFilter(request, response);
    }
}
