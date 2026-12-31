package com.fantasykai.streamers;

import com.fantasykai.query.StreamerQueryRepository.DefenseFacts;
import com.fantasykai.query.StreamerQueryRepository.KickerFacts;
import com.fantasykai.streamers.StreamerRepository.DefenseRow;
import com.fantasykai.streamers.StreamerRepository.Factors;
import com.fantasykai.streamers.StreamerRepository.KickerRow;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;

/** Stored projections made from inputs a test chooses, by the real model and the real writer. */
public final class StreamerRows {

    private static final StreamerModel MODEL = StreamerModel.load(StreamerModel.CURRENT);

    private final int season;
    private final List<KickerRow> kickers = new ArrayList<>();
    private final List<DefenseRow> defenses = new ArrayList<>();

    public StreamerRows(int season) {
        this.season = season;
    }

    /** An average defense but for what the line says its opponent scores; null is no line yet. */
    public StreamerRows defense(int week, int team, long game, Double opponentPoints) {
        double[] inputs = MODEL.defenseTypical().clone();
        inputs[0] = opponentPoints == null ? Double.NaN : opponentPoints;
        defenses.add(new DefenseRow(week, team, game, MODEL.defenseSteps(inputs), opponentPoints, inputs[3], inputs[4],
                new Factors(inputs[9], inputs[10], inputs[11], false, inputs[13], null, null, 1), new DefenseFacts(null)));
        return this;
    }

    /** The same, but for one more input, by its place in {@link StreamerModel#DEFENSE_INPUTS}. */
    public StreamerRows defense(int week, int team, long game, double opponentPoints, int input, double value) {
        double[] inputs = MODEL.defenseTypical().clone();
        inputs[0] = opponentPoints;
        inputs[input] = value;
        defenses.add(new DefenseRow(week, team, game, MODEL.defenseSteps(inputs), opponentPoints, inputs[3], inputs[4],
                new Factors(inputs[9], inputs[10], inputs[11], false, inputs[13], null, null, (int) inputs[16]), new DefenseFacts(null)));
        return this;
    }

    /** An average kicker, outdoors in no wind, but for what the line says his team scores. */
    public StreamerRows kicker(int week, long player, int team, long game, double teamPoints) {
        double[] inputs = MODEL.kickerTypical().clone();
        inputs[0] = teamPoints;
        inputs[2] = 0;
        inputs[3] = 0;
        kickers.add(new KickerRow(week, player, game, team, MODEL.kickerSteps(inputs), teamPoints, false, 0.0,
                new KickerFacts(null, null, null)));
        return this;
    }

    /** In place of every open row of the season. */
    public void save(JdbcTemplate jdbc, Instant now) {
        new StreamerRepository(jdbc).replaceOpen(season, StreamerModel.CURRENT, kickers, defenses, now);
    }
}
