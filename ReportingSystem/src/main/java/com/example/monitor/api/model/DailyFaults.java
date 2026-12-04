package com.example.monitor.api.model;

import java.time.LocalDate;
import java.util.List;

/**
 * Faults of one unit per day over its window (GET /api/units/{unitId}/daily-faults), for a line chart.
 * Every day of the window is in {@code days}, also the days without faults (faults = 0).
 *
 * @param from              first day of the window (UTC day)
 * @param to                last day of the window, the day of the last statistics run
 * @param modelMedianRate   median faults per day of the unit's model (the "normal" line); null if none
 * @param watchRate         faults per day from which the unit is WATCH (median x ranking.watch-ratio); null if no median
 * @param criticalRate      faults per day from which the unit is CRITICAL (median x ranking.critical-ratio)
 * @param ratePerDay        the unit's average faults per day over the window (what the tier is based on)
 * @param days              one entry per day, oldest first; empty when the window has no whole day yet
 */
public record DailyFaults(
        long unitId,
        String serialNumber,
        String modelName,
        LocalDate from,
        LocalDate to,
        Double modelMedianRate,
        Double watchRate,
        Double criticalRate,
        double ratePerDay,
        List<Day> days) {

    /** Faults of one day. */
    public record Day(LocalDate date, int faults) {
    }
}
