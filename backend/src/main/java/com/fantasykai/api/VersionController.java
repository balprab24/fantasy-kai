package com.fantasykai.api;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.time.Instant;
import java.util.regex.Pattern;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.info.BuildProperties;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Which build is answering: {@code GET /api/v1/version}, the one read open without an account
 * ({@code SecurityConfig}). Before it, which commit production ran was an inference from a deploy
 * log, because {@code /actuator/info} needs a token.
 *
 * <p>Both values come from {@code META-INF/build-info.properties}, which the build writes
 * (pom.xml). {@code builtAt} is when the jar was packaged. {@code commit} is the abbreviated SHA
 * it was packaged from: git's answer in the project directory, or, in the Docker build, which has
 * no .git, the SHA the deploy passes in (deploy/README.md section 7). The repository is public, so
 * neither value tells a visitor anything new.
 *
 * <p>A value the build could not record is {@code null}, never a placeholder. Without a commit the
 * build leaves an empty string (git could not run) or "unknown" (the Docker build without
 * GIT_COMMIT) behind, and passing either through would make "unknown" look like an answer.
 */
@RestController
@RequestMapping("/api/v1/version")
public class VersionController {

    private final Version version;

    public VersionController(ObjectProvider<BuildProperties> build) {
        this.version = Version.of(build.getIfAvailable());
    }

    @GetMapping
    public Version version() {
        return version;
    }

    /** The response. Both keys are always present; a value the build did not record is null. */
    @JsonInclude(JsonInclude.Include.ALWAYS)
    public record Version(String commit, String builtAt) {

        /** A SHA as git prints one, abbreviated or full: lowercase hex. */
        private static final Pattern SHA = Pattern.compile("[0-9a-f]{7,40}");

        static Version of(BuildProperties build) {
            if (build == null) {
                return new Version(null, null);
            }
            String commit = build.get("commit");
            Instant time = build.getTime();
            return new Version(
                    commit != null && SHA.matcher(commit).matches() ? commit : null,
                    time == null ? null : time.toString());
        }
    }
}
