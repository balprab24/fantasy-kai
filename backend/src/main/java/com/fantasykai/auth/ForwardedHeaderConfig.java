package com.fantasykai.auth;

import jakarta.servlet.DispatcherType;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.Collections;
import java.util.Enumeration;
import java.util.Locale;
import java.util.Set;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.boot.web.server.autoconfigure.ConditionalOnForwardedHeaderStrategy;
import org.springframework.boot.web.server.autoconfigure.ForwardedHeaderStrategy;
import org.springframework.boot.web.server.autoconfigure.servlet.ForwardedHeaderFilterCustomizer;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.Ordered;
import org.springframework.web.filter.ForwardedHeaderFilter;

/**
 * Spring's {@link ForwardedHeaderFilter}, shown only the headers Caddy writes.
 *
 * <p>{@code server.request.header.forwarded.strategy: framework} is what makes HSTS work
 * behind a TLS-terminating proxy (see the HSTS trap in docs/development.md), but the filter
 * Boot 3.5 installed honoured <em>seven</em> headers and Caddy overwrites only three:
 * {@code X-Forwarded-For}, {@code -Proto} and {@code -Host}. The other four --
 * RFC 7239 {@code Forwarded}, {@code X-Forwarded-Prefix}, {@code -Port} and
 * {@code -Ssl} -- arrived from the client untouched and were believed. Two of
 * them broke the auth rate limiter through Caddy as configured for production,
 * reproduced against a local copy of that stack on 2026-09-24 (production itself
 * was not probed):
 * {@code Forwarded: for=...} minted a fresh bucket per forged address, and
 * {@code X-Forwarded-Prefix} moved the request URI outside the limiter's path.
 *
 * <p>So this is an allowlist, not a denylist: a forwarded header is believed
 * only if the proxy in front of us is known to overwrite it. Caddy strips the
 * other four as well ({@code deploy/Caddyfile}); either layer alone closes both
 * header bypasses, which is the point -- a future CDN, a second proxy, or a
 * published port turns one of them off without an error.
 *
 * <p>Boot 4.2's own filter ignores {@code Forwarded} and {@code -Prefix} unless told otherwise.
 * It still believes {@code -Port} and {@code -Ssl}, so the allowlist stays, and it does not rest
 * on a default that changed once already.
 *
 * <p>{@code X-Forwarded-For} stays trusted, and stays forgeable at this layer:
 * Caddy replacing it is still load-bearing. {@code AuthRateLimitTests} pins that.
 *
 * <p>Boot's own registration backs off ({@code @ConditionalOnMissingFilterBean})
 * when this bean exists; {@code AuthRateLimitTests} asserts there is exactly one.
 * Boot's own condition, so switching the strategy off removes this too, under either of the
 * property's names.
 */
@Configuration(proxyBeanMethods = false)
@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
@ConditionalOnForwardedHeaderStrategy(ForwardedHeaderStrategy.FRAMEWORK)
class ForwardedHeaderConfig {

    /** Lower-cased. What Caddy sets or replaces when {@code trusted_proxies} is unset. */
    static final Set<String> WRITTEN_BY_PROXY =
            Set.of("x-forwarded-for", "x-forwarded-proto", "x-forwarded-host");

    /**
     * Everything Boot 4.2.1's registration does ({@code ServletWebServerConfiguration}), which
     * this one replaces -- including the customizer through which Tomcat applies
     * {@code server.tomcat.servlet.use-relative-redirects}. Dropping that would make the property
     * a silent no-op. Two properties are ignored on purpose: {@code naming} and {@code use-prefix},
     * beside {@code strategy}, would each believe a header Caddy does not write.
     */
    @Bean
    FilterRegistrationBean<ForwardedHeaderFilter> proxyForwardedHeaderFilter(
            ObjectProvider<ForwardedHeaderFilterCustomizer> customizers) {
        ProxyWrittenOnly filter = new ProxyWrittenOnly();
        customizers.ifAvailable(customizer -> customizer.customize(filter));
        FilterRegistrationBean<ForwardedHeaderFilter> registration = new FilterRegistrationBean<>(filter);
        registration.setDispatcherTypes(DispatcherType.REQUEST, DispatcherType.ASYNC, DispatcherType.ERROR);
        registration.setOrder(Ordered.HIGHEST_PRECEDENCE);
        return registration;
    }

    /**
     * Hides every untrusted forwarded header, then lets Spring do the rest.
     * The error dispatch reaches {@code doFilterInternal} too (Spring's
     * {@code doFilterNestedErrorDispatch} calls it), so one override covers both.
     */
    static final class ProxyWrittenOnly extends ForwardedHeaderFilter {

        ProxyWrittenOnly() {
            super(false); // X-Forwarded-*, never RFC 7239's Forwarded
        }

        @Override
        protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                FilterChain chain) throws ServletException, IOException {
            super.doFilterInternal(new UntrustedForwardedHeadersHidden(request), response, chain);
        }
    }

    private static final class UntrustedForwardedHeadersHidden extends HttpServletRequestWrapper {

        UntrustedForwardedHeadersHidden(HttpServletRequest request) {
            super(request);
        }

        static boolean untrusted(String name) {
            String header = name.toLowerCase(Locale.ROOT);
            boolean forwarding = header.equals("forwarded") || header.startsWith("x-forwarded-");
            return forwarding && !WRITTEN_BY_PROXY.contains(header);
        }

        @Override
        public String getHeader(String name) {
            return untrusted(name) ? null : super.getHeader(name);
        }

        @Override
        public Enumeration<String> getHeaders(String name) {
            return untrusted(name) ? Collections.emptyEnumeration() : super.getHeaders(name);
        }

        @Override
        public Enumeration<String> getHeaderNames() {
            return Collections.enumeration(Collections.list(super.getHeaderNames()).stream()
                    .filter(name -> !untrusted(name))
                    .toList());
        }
    }
}
