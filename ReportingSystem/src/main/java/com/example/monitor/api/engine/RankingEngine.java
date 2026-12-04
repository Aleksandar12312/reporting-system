package com.example.monitor.api.engine;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import com.example.monitor.api.config.RankingProperties;
import com.example.monitor.api.model.Tier;
import com.example.monitor.api.model.UnitLocation;
import com.example.monitor.api.model.UnitScore;

/**
 * Turns the numbers of the statistics tables into tiers. Pure Java: no Spring, no database.
 * The rate, the exposure days and the model median are already calculated by the statistics job.
 *
 * <ol>
 *   <li>ratio = rate / median of the unit's model (null when there is no usable median)</li>
 *   <li>tier: fewer than min-faults faults is OK; no ratio is NO_BASELINE;
 *       ratio >= critical-ratio is CRITICAL; ratio >= watch-ratio is WATCH; otherwise OK</li>
 * </ol>
 */
public final class RankingEngine {

    /** One row of unit_stats with the unit's serial number, model name, location and the model's median. */
    public record ScoreRow(long unitId, String serialNumber, String modelName, int faults, double exposureDays,
                           double ratePerDay, Double modelMedianRate, UnitLocation location) {
    }

    /** Highest ratio first; units without a ratio last; equal ratios by unit id. */
    private static final Comparator<UnitScore> WORST_FIRST = Comparator
            .comparing(UnitScore::ratioToModel, Comparator.nullsLast(Comparator.<Double>reverseOrder()))
            .thenComparingLong(UnitScore::unitId);

    private final RankingProperties props;

    public RankingEngine(RankingProperties props) {
        this.props = props;
    }

    /** One score per row, worst first. */
    public List<UnitScore> score(List<ScoreRow> rows) {
        List<UnitScore> scores = new ArrayList<>(rows.size());
        for (ScoreRow r : rows) {
            Double median = r.modelMedianRate();
            Double ratio = (median == null || median <= 0) ? null : r.ratePerDay() / median;
            scores.add(new UnitScore(
                    r.unitId(), r.serialNumber(), r.modelName(), r.location(), r.faults(), r.exposureDays(), r.ratePerDay(),
                    median, ratio, tierOf(r.faults(), ratio), List.of()));
        }
        scores.sort(WORST_FIRST);
        return List.copyOf(scores);
    }

    private Tier tierOf(int faults, Double ratio) {
        if (faults < props.minFaults()) {
            return Tier.OK;
        }
        if (ratio == null) {
            return Tier.NO_BASELINE;
        }
        if (ratio >= props.criticalRatio()) {
            return Tier.CRITICAL;
        }
        if (ratio >= props.watchRatio()) {
            return Tier.WATCH;
        }
        return Tier.OK;
    }
}
