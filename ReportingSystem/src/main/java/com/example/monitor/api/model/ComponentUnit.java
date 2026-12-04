package com.example.monitor.api.model;

/**
 * One unit in the list of ONE component (GET /api/components/{id}/units): who the unit is, its overall numbers
 * (the same as in {@link UnitScore}) and how that component is doing. Everything a row of the list shows, so the
 * front does not need a GET /api/units/{id} per row.
 *
 * @param unitId          the unit
 * @param serialNumber    its serial number
 * @param modelName       its model
 * @param location        where it stands; null if unknown
 * @param tier            tier of the unit (as in UnitScore: at least WATCH while a component has a PROBLEM)
 * @param faults          faults in the unit's window
 * @param exposureDays    length of the window in days
 * @param ratePerDay      faults per day
 * @param modelMedianRate median faults per day of its model; null if the model has no baseline
 * @param ratioToModel    ratePerDay / modelMedianRate; null if there is no usable median
 * @param issue           the state of this component for the unit
 */
public record ComponentUnit(long unitId, String serialNumber, String modelName, UnitLocation location,
                            Tier tier, int faults, double exposureDays, double ratePerDay,
                            Double modelMedianRate, Double ratioToModel, ComponentIssue issue) {

    /** The row of a scored unit for the given component. */
    public static ComponentUnit of(UnitScore score, ComponentIssue issue) {
        return new ComponentUnit(score.unitId(), score.serialNumber(), score.modelName(), score.location(),
                score.tier(), score.faults(), score.exposureDays(), score.ratePerDay(), score.modelMedianRate(),
                score.ratioToModel(), issue);
    }
}
