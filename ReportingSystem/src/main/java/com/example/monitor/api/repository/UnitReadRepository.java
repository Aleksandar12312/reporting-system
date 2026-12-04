package com.example.monitor.api.repository;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import com.example.monitor.api.engine.RankingEngine.ScoreRow;
import com.example.monitor.config.DataSourceConfig;
import com.example.monitor.stats.repository.StatsRepository;
import com.example.monitor.api.model.FaultBreakdown;
import com.example.monitor.api.model.FaultRanking;
import com.example.monitor.api.model.ModelStatsRow;
import com.example.monitor.api.model.UnitEvent;
import com.example.monitor.api.model.UnitLocation;
import com.example.monitor.api.model.UnitRef;

/**
 * Read-only SQL of the REST API. Everything is read from the data warehouse: the statistics tables (unit_stats,
 * model_stats, unit_event_daily) and the copies dim_unit, dim_unit_type, dim_event_source, which the statistics
 * job keeps up to date. The component of an event (part) is dim_event_source.part (never NULL).
 * The event lists of a unit ({@link #loadEvents}) read fact_event, the copy of the source events.
 *
 * The window of a unit is the one the job used: from the day of unit_stats.window_start to the day of
 * unit_stats.computed_at. So the counts here always match the faults_in_window of unit_stats.
 */
@Repository
public class UnitReadRepository {

    private final JdbcTemplate jdbc;

    /** @param jdbc the data warehouse (the REST API never reads the source database) */
    public UnitReadRepository(@Qualifier(DataSourceConfig.DWH_JDBC) JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** The names of the faults (dim_event_source.category = 'FAULT'), alphabetical. */
    public List<String> loadFaultKinds() {
        return jdbc.queryForList(StatsRepository.DWH_FAULT_SOURCES_SQL + " order by source", String.class);
    }

    /** Every unit with its window numbers and the median of its model. */
    public List<ScoreRow> loadScoreRows() {
        return loadScoreRows(null);
    }

    /** Like {@link #loadScoreRows()}, but only one unit when unitId is given (empty list if it is unknown). */
    public List<ScoreRow> loadScoreRows(Long unitId) {
        String where = unitId == null ? "" : " where us.unit_id = ?";
        Object[] args = unitId == null ? new Object[0] : new Object[] {unitId};
        return jdbc.query("""
                select us.unit_id, u.serial_number, t.model_name, us.faults_in_window, us.exposure_days,
                       us.rate_per_day, ms.median_rate_per_day,
                       l.id as location_id, l.name as location_name, l.city as location_city, l.country_code as location_country
                from unit_stats us
                join dim_unit u on u.id = us.unit_id
                join dim_unit_type t on t.id = u.unit_type_id
                left join dim_location l on l.id = u.location_id
                left join model_stats ms on ms.unit_type_id = u.unit_type_id
                """ + where,
                (rs, rowNum) -> new ScoreRow(
                        rs.getLong("unit_id"), rs.getString("serial_number"), rs.getString("model_name"),
                        rs.getInt("faults_in_window"), rs.getDouble("exposure_days"), rs.getDouble("rate_per_day"),
                        rs.getObject("median_rate_per_day", Double.class), location(rs)),
                args);
    }

    /** The id of the unit with exactly this serial number (dim_unit); empty if there is none. */
    public Optional<Long> findUnitIdBySerial(String serialNumber) {
        return jdbc.queryForList("select id from dim_unit where serial_number = ? order by id limit 1",
                Long.class, serialNumber).stream().findFirst();
    }

    /**
     * Units whose serial number starts with {@code prefix}, alphabetical, at most {@code limit}.
     * Uses the index on dim_unit.serial_number; % and _ in the prefix are taken literally.
     */
    public List<UnitRef> searchBySerial(String prefix, int limit) {
        String pattern = prefix.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%";
        return jdbc.query("""
                select u.id, u.serial_number, t.model_name,
                       l.id as location_id, l.name as location_name, l.city as location_city, l.country_code as location_country
                from dim_unit u
                join dim_unit_type t on t.id = u.unit_type_id
                left join dim_location l on l.id = u.location_id
                where u.serial_number like ?
                order by u.serial_number, u.id
                limit ?
                """,
                (rs, rowNum) -> new UnitRef(rs.getLong("id"), rs.getString("serial_number"), rs.getString("model_name"),
                        location(rs)),
                pattern, limit);
    }

    /** First and last day of a unit's window (unit_stats), as the statistics job counted it. */
    public record WindowDays(LocalDate from, LocalDate to) {
    }

    /** The window of one unit in whole days; empty if the unit has no unit_stats row. */
    public Optional<WindowDays> loadWindowDays(long unitId) {
        return jdbc.query("select date(window_start) as d_from, date(computed_at) as d_to from unit_stats where unit_id = ?",
                (rs, rowNum) -> new WindowDays(rs.getObject("d_from", LocalDate.class), rs.getObject("d_to", LocalDate.class)),
                unitId).stream().findFirst();
    }

    /** Faults (dim_event_source.category = 'FAULT') of one unit per day in its window; days without faults are left out. */
    public Map<LocalDate, Integer> loadDailyFaults(long unitId) {
        Map<LocalDate, Integer> byDay = new HashMap<>();
        jdbc.query("""
                select d.event_date, sum(d.event_count) as faults
                from unit_event_daily d
                join unit_stats us on us.unit_id = d.unit_id
                join dim_event_source es on es.source = d.source and es.category = 'FAULT'
                where d.unit_id = ?
                  and d.event_date >= date(us.window_start) and d.event_date <= date(us.computed_at)
                group by d.event_date
                """,
                rs -> {
                    byDay.put(rs.getObject("event_date", LocalDate.class), rs.getInt("faults"));
                },
                unitId);
        return byDay;
    }

    /**
     * Work and problem events of one unit per day in its window, for one component; days without any of them
     * are left out. Value: {work, problems}.
     */
    public Map<LocalDate, int[]> loadDailyComponentCounts(long unitId, List<String> work, List<String> problems) {
        List<String> all = new ArrayList<>(work);
        problems.stream().filter(p -> !all.contains(p)).forEach(all::add);
        List<Object> args = new ArrayList<>();
        args.addAll(work);
        args.addAll(problems);
        args.add(unitId);
        args.addAll(all);
        Map<LocalDate, int[]> byDay = new HashMap<>();
        jdbc.query("""
                select d.event_date,
                       sum(case when d.source in (%1$s) then d.event_count else 0 end) as work,
                       sum(case when d.source in (%2$s) then d.event_count else 0 end) as problems
                from unit_event_daily d
                join unit_stats us on us.unit_id = d.unit_id
                where d.unit_id = ?
                  and d.event_date >= date(us.window_start) and d.event_date <= date(us.computed_at)
                  and d.source in (%3$s)
                group by d.event_date
                """.formatted(placeholders(work), placeholders(problems), placeholders(all)),
                rs -> {
                    byDay.put(rs.getObject("event_date", LocalDate.class),
                            new int[] {rs.getInt("work"), rs.getInt("problems")});
                },
                args.toArray());
        return byDay;
    }

    /** "?, ?, ?" with one placeholder per name; "null" for an empty list (matches nothing, valid SQL). */
    private static String placeholders(List<String> names) {
        return names.isEmpty() ? "null" : String.join(", ", Collections.nCopies(names.size(), "?"));
    }

    /** One row per model. */
    public List<ModelStatsRow> loadModelStats() {
        return jdbc.query("""
                select unit_type_id, model_name, window_days, unit_count, baseline_unit_count, faults_in_window,
                       median_rate_per_day, mean_rate_per_day, computed_at
                from model_stats
                order by model_name
                """,
                (rs, rowNum) -> new ModelStatsRow(
                        rs.getLong("unit_type_id"), rs.getString("model_name"), rs.getInt("window_days"),
                        rs.getInt("unit_count"), rs.getInt("baseline_unit_count"), rs.getLong("faults_in_window"),
                        rs.getObject("median_rate_per_day", Double.class),
                        rs.getObject("mean_rate_per_day", Double.class),
                        rs.getObject("computed_at", LocalDateTime.class)));
    }

    /** When unit_stats was last calculated (UTC); null while the table is empty. */
    public LocalDateTime loadLastComputedAt() {
        return jdbc.queryForObject("select max(computed_at) from unit_stats", LocalDateTime.class);
    }

    /** Faults of one unit by component and fault name in its window, most frequent first. */
    public List<FaultBreakdown> loadBreakdown(long unitId) {
        List<Object> args = new ArrayList<>();
        args.add(unitId);
        List<FaultRow> rows = jdbc.query("""
                select es.part, d.source as fault, sum(d.event_count) as fault_count
                from unit_event_daily d
                join unit_stats us on us.unit_id = d.unit_id
                join dim_event_source es on es.source = d.source and es.category = 'FAULT'
                where d.unit_id = ?
                  and d.event_date >= date(us.window_start) and d.event_date <= date(us.computed_at)
                group by es.part, d.source
                order by fault_count desc, 1, 2
                """,
                (rs, rowNum) -> new FaultRow(rs.getString("part"), rs.getString("fault"), rs.getInt("fault_count")),
                args.toArray());
        return withPercentages(unitId, rows);
    }

    /** Units with the most faults of one kind in their window, most first; units without that fault are left out. */
    public List<FaultRanking> loadFaultRanking(String fault, int limit) {
        return jdbc.query("""
                select u.id as unit_id, u.serial_number, t.model_name, us.exposure_days,
                       l.id as location_id, l.name as location_name, l.city as location_city, l.country_code as location_country,
                       sum(d.event_count) as fault_count
                from unit_event_daily d
                join unit_stats us on us.unit_id = d.unit_id
                join dim_unit u on u.id = d.unit_id
                join dim_unit_type t on t.id = u.unit_type_id
                left join dim_location l on l.id = u.location_id
                where d.source = ?
                  and d.event_date >= date(us.window_start) and d.event_date <= date(us.computed_at)
                group by u.id, u.serial_number, t.model_name, us.exposure_days, l.id, l.name, l.city, l.country_code
                order by fault_count desc, u.id
                limit ?
                """,
                (rs, rowNum) -> {
                    int faults = rs.getInt("fault_count");
                    double exposureDays = rs.getDouble("exposure_days");
                    double rate = exposureDays > 0 ? faults / exposureDays : 0;
                    return new FaultRanking(rs.getLong("unit_id"), rs.getString("serial_number"),
                            rs.getString("model_name"), location(rs), fault, faults, exposureDays, rate);
                },
                fault, limit);
    }

    /**
     * Newest events of one unit, over its whole history (not only the window), from fact_event, the copy of the
     * source events (as fresh as the last run of the statistics job). With faultsOnly only the faults
     * (dim_event_source.category = 'FAULT') are returned.
     */
    public List<UnitEvent> loadEvents(long unitId, boolean faultsOnly, int limit) {
        List<Object> args = new ArrayList<>();
        args.add(unitId);
        String sourceFilter = "";
        if (faultsOnly) {
            sourceFilter = " and e.source in (" + StatsRepository.DWH_FAULT_SOURCES_SQL + ")";
        }
        args.add(limit);
        String sql = "select e.id, e.unit_id, e.event_time, e.type, es.part, e.source from fact_event e"
                + " left join dim_event_source es on es.source = e.source where e.unit_id = ?"
                + sourceFilter + " order by e.event_time desc, e.id desc limit ?";
        return jdbc.query(sql, (rs, rowNum) -> new UnitEvent(
                rs.getLong("id"), rs.getLong("unit_id"), rs.getObject("event_time", LocalDateTime.class),
                rs.getString("type"), rs.getString("part"), rs.getString("source")), args.toArray());
    }

    /**
     * The location of the current row: the columns location_id, location_name, location_city and location_country
     * of a "left join dim_location l" (see {@link #LOCATION_COLUMNS}); null when the unit has no location row.
     */
    static UnitLocation location(ResultSet rs) throws SQLException {
        long id = rs.getLong("location_id");
        if (rs.wasNull()) {
            return null;
        }
        return new UnitLocation(id, rs.getString("location_name"), rs.getString("location_city"),
                rs.getString("location_country"));
    }

    /** The select columns read by {@link #location}, for a query with "left join dim_location l". */
    static final String LOCATION_COLUMNS = "l.id as location_id, l.name as location_name, l.city as location_city, l.country_code as location_country";

    /** One line of the breakdown query, before the percentages are added. */
    record FaultRow(String part, String fault, int faults) {
    }

    /** Adds each row's share of all the unit's faults, in percent with one decimal. */
    static List<FaultBreakdown> withPercentages(long unitId, List<FaultRow> rows) {
        int total = rows.stream().mapToInt(FaultRow::faults).sum();
        if (total == 0) {
            return Collections.emptyList();
        }
        return rows.stream()
                .map(r -> new FaultBreakdown(unitId, r.part(), r.fault(), r.faults(),
                        Math.round(1000.0 * r.faults() / total) / 10.0))
                .toList();
    }
}
