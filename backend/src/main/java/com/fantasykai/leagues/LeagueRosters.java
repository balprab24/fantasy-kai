package com.fantasykai.leagues;

import com.fantasykai.leagues.LeagueRepository.LeagueRow;
import com.fantasykai.leagues.LeagueRepository.RosterRow;
import com.fantasykai.leagues.LeagueRepository.TeamRow;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import tools.jackson.databind.ObjectMapper;

/** Who has whom in a member's league, and how it scores kickers and defenses. For a list of players to pick up. */
@Service
public class LeagueRosters {

    /** @param team its name; {@code mine} is false too when the member has not said which team is theirs */
    public record Owner(String team, boolean mine) {}

    /**
     * @param players   by our player id; one who is absent is on no team
     * @param defenses  by our team id
     * @param unmatched roster spots we could not match to anybody. One of them can be a kicker who then looks free
     */
    public record Owned(long leagueId, int season, LeagueStreamerRules rules, Map<Long, Owner> players,
            Map<Integer, Owner> defenses, int unmatched) {}

    private final LeagueRepository leagues;
    private final ObjectMapper json;

    LeagueRosters(LeagueRepository leagues, ObjectMapper json) {
        this.leagues = leagues;
        this.json = json;
    }

    /** @throws LeagueNotFoundException when there is none, or it is somebody else's: the same answer */
    public Owned of(long userId, long leagueId) {
        LeagueRow league = leagues.find(leagueId, userId)
                .orElseThrow(() -> new LeagueNotFoundException("No league with id " + leagueId + "."));
        Map<String, Owner> owners = leagues.teams(leagueId, userId).stream().collect(Collectors.toMap(
                TeamRow::externalTeamId,
                team -> new Owner(team.name(), team.externalTeamId().equals(league.myTeamExternalId()))));
        List<RosterRow> roster = leagues.roster(leagueId, userId);
        Map<Long, Owner> players = new HashMap<>();
        Map<Integer, Owner> defenses = new HashMap<>();
        int unmatched = 0;
        for (RosterRow spot : roster) {
            Owner owner = owners.get(spot.externalTeamId());
            if (spot.defenseTeamId() != null) {
                defenses.put(spot.defenseTeamId(), owner);
            } else if (spot.playerId() != null) {
                players.put(spot.playerId(), owner);
            } else {
                unmatched++;
            }
        }
        return new Owned(leagueId, league.season(), LeagueStreamerRules.of(json, league.unmodeled()), players, defenses,
                unmatched);
    }
}
