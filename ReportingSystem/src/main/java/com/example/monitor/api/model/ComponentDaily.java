package com.example.monitor.api.model;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

/**
 * One component of one unit per day over the unit's window (GET /api/units/{unitId}/components/{id}/daily),
 * for a line chart of how the component did, e.g. the share of rejected notes of the scanner day by day.
 * Every day of the window is in {@code days}, also the days without events.
 *
 * @param metric        SHARE: value = problems / work (0 to 1); PER_DAY: value = problems that day
 * @param modelMedian   median of the same value over the units of the model (the "normal" line); null if none
 * @param threshold     value from which the component has a PROBLEM (modelMedian x the component's ratio)
 * @param value         the unit's value over the window or since "marked OK" (what the status is based on)
 * @param status        OK or PROBLEM, as in the other calls
 * @param countingSince start of the data the status is based on (window start, or the day after "marked OK")
 * @param days          one entry per day, oldest first
 */
public record ComponentDaily(
        long unitId,
        String serialNumber,
        String component,
        IssueMetric metric,
        LocalDate from,
        LocalDate to,
        Double modelMedian,
        Double threshold,
        Double value,
        IssueStatus status,
        LocalDateTime countingSince,
        List<Day> days) {

    /**
     * One day.
     *
     * @param work     work events that day (SHARE only, e.g. notes read; 0 for PER_DAY)
     * @param problems problem events that day (e.g. notes rejected)
     * @param value    SHARE: problems / work, null on a day without work; PER_DAY: problems
     */
    public record Day(LocalDate date, int work, int problems, Double value) {
    }
}
