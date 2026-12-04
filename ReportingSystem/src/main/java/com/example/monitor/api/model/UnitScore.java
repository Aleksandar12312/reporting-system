package com.example.monitor.api.model;

import java.util.List;

/**
 * One unit as the REST API returns it (GET /api/units/scores and similar). The tier is the tier of the fault rate,
 * but at least WATCH while a component has a PROBLEM (see {@link #withIssues}).
 *
 * @param unitId          internal id of the unit (used in the URLs); show serialNumber to people
 * @param serialNumber    serial number of the unit (dim_unit.serial_number), what people know the machine by
 * @param location        where the unit stands; null if its location is unknown
 * @param faults          faults in the unit's window (unit_stats.faults_in_window)
 * @param exposureDays    length of the window in days
 * @param ratePerDay      faults divided by exposure days
 * @param modelMedianRate median rate of the units of the same model; null if the model has no baseline unit
 * @param ratioToModel    ratePerDay divided by modelMedianRate; null if there is no usable median
 * @param issues          one entry per component of ranking.components: is something wrong with it
 */
public record UnitScore(
        long unitId,
        String serialNumber,
        String modelName,
        UnitLocation location,
        int faults,
        double exposureDays,
        double ratePerDay,
        Double modelMedianRate,
        Double ratioToModel,
        Tier tier,
        List<ComponentIssue> issues) {

    public UnitScore {
        issues = issues == null ? List.of() : List.copyOf(issues);
    }

    /**
     * The same score with the given component messages. A unit with a component that has a PROBLEM is at least WATCH: OK and NO_BASELINE
     * become WATCH, WATCH and CRITICAL stay. Marking the component as OK removes the message, so the tier of the fault
     * rate applies again. Rate and ratio stay as they were.
     */
    public UnitScore withIssues(List<ComponentIssue> newIssues) {
        boolean wrong = newIssues != null && newIssues.stream().anyMatch(i -> i.status() != IssueStatus.OK);
        Tier newTier = wrong && (tier == Tier.OK || tier == Tier.NO_BASELINE) ? Tier.WATCH : tier;
        return new UnitScore(unitId, serialNumber, modelName, location, faults, exposureDays, ratePerDay, modelMedianRate,
                ratioToModel, newTier, newIssues);
    }

    /** True for WATCH and CRITICAL. */
    public boolean isFlagged() {
        return tier == Tier.WATCH || tier == Tier.CRITICAL;
    }
}
