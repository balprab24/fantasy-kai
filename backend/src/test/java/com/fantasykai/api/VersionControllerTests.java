package com.fantasykai.api;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Properties;
import org.junit.jupiter.api.Test;
import org.springframework.boot.info.BuildProperties;

/**
 * What {@code GET /api/v1/version} says for each thing a build can leave behind. The endpoint's
 * security and its real build-info are ReadApiTests' {@code theVersionIsTheOneReadWithoutAnAccount}.
 */
class VersionControllerTests {

    @Test
    void reportsTheCommitAndTheBuildTimeTheBuildRecorded() {
        VersionController.Version version = VersionController.Version.of(
                build("6845fa1", "2026-12-02T23:28:43Z"));

        assertThat(version.commit()).isEqualTo("6845fa1");
        assertThat(version.builtAt()).isEqualTo("2026-12-02T23:28:43Z");
    }

    @Test
    void aFullShaIsACommitToo() {
        assertThat(VersionController.Version.of(
                build("6845fa1c46eb2bf6c0b365d2d1f5677fbc558b9e", "2026-12-02T23:28:43Z")).commit())
                .isEqualTo("6845fa1c46eb2bf6c0b365d2d1f5677fbc558b9e");
    }

    /**
     * Where git cannot run, build-info holds an empty string; the Docker build without
     * GIT_COMMIT writes "unknown"; an unresolved Maven expression is the third shape a broken
     * build could leave. None is a commit, and none is reported as one.
     */
    @Test
    void whatABuildWithoutItsCommitLeavesBehindIsNullNotAPlaceholder() {
        for (String leftBehind : new String[] {"", "${git.commit.short}", "unknown", "6845FA1", "abc12"}) {
            VersionController.Version version = VersionController.Version.of(
                    build(leftBehind, "2026-12-02T23:28:43Z"));

            assertThat(version.commit()).as("[%s]", leftBehind).isNull();
            assertThat(version.builtAt()).as("[%s]", leftBehind).isEqualTo("2026-12-02T23:28:43Z");
        }
    }

    @Test
    void noBuildInfoAtAllIsTwoNulls() {
        VersionController.Version version = VersionController.Version.of(null);

        assertThat(version.commit()).isNull();
        assertThat(version.builtAt()).isNull();
    }

    @Test
    void noBuildTimeIsANullTime() {
        Properties entries = new Properties();
        entries.setProperty("commit", "6845fa1");

        VersionController.Version version = VersionController.Version.of(new BuildProperties(entries));

        assertThat(version.commit()).isEqualTo("6845fa1");
        assertThat(version.builtAt()).isNull();
    }

    private static BuildProperties build(String commit, String time) {
        Properties entries = new Properties();
        entries.setProperty("commit", commit);
        entries.setProperty("time", time);
        return new BuildProperties(entries);
    }
}
