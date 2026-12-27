package com.fantasykai.leagues;

import com.fantasykai.leagues.LeagueDtos.EspnImportRequest;
import com.fantasykai.leagues.LeagueDtos.EspnPreviewRequest;
import com.fantasykai.leagues.LeagueDtos.LeaguePreview;
import com.fantasykai.leagues.LeagueDtos.LeagueView;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * The two ways into an ESPN league: its link when it is public, a file its member saved when it is not. Each has a
 * look that stores nothing and an import, and from then on it is a league like any other ({@link LeagueController}).
 *
 * <p>The league's number and the member's team travel in the body, never in the address, which the proxy logs.
 */
@RestController
@RequestMapping("/api/v1/leagues/espn")
class EspnLeagueController {

    private final LeagueService leagues;
    private final EspnUpload upload;

    EspnLeagueController(LeagueService leagues, EspnUpload upload) {
        this.leagues = leagues;
        this.upload = upload;
    }

    /** The league and its teams. Stores nothing. */
    @PostMapping("/preview")
    @PreAuthorize("isAuthenticated()")
    LeaguePreview preview(@Valid @RequestBody EspnPreviewRequest request, @AuthenticationPrincipal Long userId) {
        return leagues.preview(userId, EspnLeagueProvider.PLATFORM, EspnLeagueProvider.leagueId(request.league()),
                request.season());
    }

    @PostMapping
    @PreAuthorize("isAuthenticated()")
    ResponseEntity<LeagueView> importLeague(@Valid @RequestBody EspnImportRequest request,
            @AuthenticationPrincipal Long userId) {
        return ResponseEntity.status(HttpStatus.CREATED).body(leagues.importPublic(userId, EspnLeagueProvider.PLATFORM,
                EspnLeagueProvider.leagueId(request.league()), request.season(), request.myTeamExternalId()));
    }

    /** The league in a saved file and its teams. Stores nothing. The body is read by {@link EspnUpload}, not here. */
    @PostMapping("/file/preview")
    @PreAuthorize("isAuthenticated()")
    LeaguePreview previewFile(HttpServletRequest request, @AuthenticationPrincipal Long userId) {
        return leagues.preview(userId, EspnLeagueProvider.PLATFORM, upload.read(request).reading());
    }

    /** Imports the league in a saved file, or refreshes the member's copy of it. */
    @PostMapping("/file")
    @PreAuthorize("isAuthenticated()")
    LeagueView importFile(HttpServletRequest request, @AuthenticationPrincipal Long userId) {
        EspnUpload.File file = upload.read(request);
        return leagues.importFile(userId, EspnLeagueProvider.PLATFORM, file.reading(), file.myTeamExternalId());
    }
}
