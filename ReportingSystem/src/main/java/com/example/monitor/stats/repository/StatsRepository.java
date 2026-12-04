package com.example.monitor.stats.repository;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.stereotype.Repository;

import com.example.monitor.config.DataSourceConfig;
import com.example.monitor.config.DwhSchemaInitializer;
import com.example.monitor.stats.model.EtlState;
import com.example.monitor.stats.model.ModelStats;
import com.example.monitor.stats.model.UnitStats;

/**
 * All SQL of the statistics ETL. It works on two databases:
 * <ul>
 *   <li>source: only the table event is read (new events, the check event of a re-seed)</li>
 *   <li>fact_event: the copy of every source event in the data warehouse (read by the REST API)</li>
 *   <li>data warehouse: everything else is read and written there (tables of db/schema_stats.sql, the user tables
 *       unit_reset and unit_issue_ack, and the copies dim_unit, dim_unit_type, dim_event_source)</li>
 * </ul>
 * The data warehouse tables:
 * <ul>
 *   <li>unit_event_daily: events per unit, day and event name (every event with a source, not only faults)</li>
 *   <li>unit_stats: one row per unit (faults and rate in the window)</li>
 *   <li>model_stats: one row per model (median and mean rate)</li>
 *   <li>stats_etl_state: one row, the id of the last event already counted</li>
 * </ul>
 */
@Repository
@ConditionalOnProperty(prefix = "stats", name = "enabled", havingValue = "true", matchIfMissing = true)
public class StatsRepository {

    /**
     * The names of the faults in the DATA WAREHOUSE (its copy dim_event_source). The one place in the job that
     * decides what a fault is; used as "source in (" + DWH_FAULT_SOURCES_SQL + ")".
     */
    public static final String DWH_FAULT_SOURCES_SQL = "select source from dim_event_source where category = 'FAULT'";

    /** Rows per batch when the counted events are written into unit_event_daily. */
    private static final int DAILY_BATCH_SIZE = 5_000;

    /** Event ids read from the source at once while copying into fact_event (keeps the memory small). */
    private static final long COPY_ID_STEP = 50_000;

    private final JdbcTemplate source;
    private final JdbcTemplate dwh;

    public StatsRepository(@Qualifier(DataSourceConfig.SOURCE_JDBC) JdbcTemplate source,
                           @Qualifier(DataSourceConfig.DWH_JDBC) JdbcTemplate dwh) {
        this.source = source;
        this.dwh = dwh;
    }

    // ------------------------------------------------------------------ tables

    /** Creates the data warehouse tables if they are missing; never removes data. */
    public void createTablesIfMissing() {
        ResourceDatabasePopulator populator = new ResourceDatabasePopulator();
        for (String script : DwhSchemaInitializer.SCRIPTS) {
            populator.addScript(new ClassPathResource(script));
        }
        populator.execute(dwh.getDataSource());
    }

    // ------------------------------------------------------------------ state and checks

    /** The state row (data warehouse), locked until the end of the transaction. Empty on the very first run. */
    public Optional<EtlState> loadState() {
        return dwh.query("""
                select last_event_id, check_event_id, check_unit_id, check_event_time
                from stats_etl_state where id = 1 for update
                """,
                (rs, rowNum) -> new EtlState(
                        rs.getLong("last_event_id"),
                        rs.getObject("check_event_id", Long.class),
                        rs.getObject("check_unit_id", Long.class),
                        rs.getObject("check_event_time", LocalDateTime.class)))
                .stream().findFirst();
    }

    /**
     * Remembers (data warehouse) that every event up to {@code lastEventId} is counted, together with a check event
     * read from the source.
     */
    public void saveState(long lastEventId, LocalDateTime now) {
        List<Object[]> check = source.query(
                "select id, unit_id, event_time from event where id <= ? order by id desc limit 1",
                (rs, rowNum) -> new Object[] {
                        rs.getLong("id"), rs.getLong("unit_id"), rs.getObject("event_time", LocalDateTime.class)},
                lastEventId);
        Object[] c = check.isEmpty() ? new Object[] {null, null, null} : check.get(0);
        dwh.update("""
                insert into stats_etl_state (id, last_event_id, check_event_id, check_unit_id, check_event_time, updated_at)
                values (1, ?, ?, ?, ?, ?)
                on duplicate key update last_event_id = values(last_event_id), check_event_id = values(check_event_id),
                    check_unit_id = values(check_unit_id), check_event_time = values(check_event_time),
                    updated_at = values(updated_at)
                """, lastEventId, c[0], c[1], c[2], now);
    }

    /** The highest event id that is in the source table right now (0 when the table is empty). */
    public long maxEventId() {
        Long max = source.queryForObject("select coalesce(max(id), 0) from event", Long.class);
        return max == null ? 0 : max;
    }

    /** True when the check event of the state is still in the source event table, unchanged. */
    public boolean checkEventIsUnchanged(EtlState state) {
        Integer found = source.queryForObject(
                "select count(*) from event where id = ? and unit_id = ? and event_time = ?",
                Integer.class, state.checkEventId(), state.checkUnitId(), state.checkEventTime());
        return found != null && found > 0;
    }

    public boolean factEventTableIsEmpty() {
        Integer any = dwh.queryForObject("select exists(select 1 from fact_event)", Integer.class);
        return any == null || any == 0;
    }

    public boolean dailyTableIsEmpty() {
        Integer any = dwh.queryForObject("select exists(select 1 from unit_event_daily)", Integer.class);
        return any == null || any == 0;
    }

    /** True when at least one source event with a source name has an id up to {@code eventId}. */
    public boolean eventsExistUpTo(long eventId) {
        Integer any = source.queryForObject(
                "select exists(select 1 from event where id <= ? and source is not null)", Integer.class, eventId);
        return any != null && any > 0;
    }

    /**
     * Empties the statistics and forgets the state, so the next steps count every event again.
     * DELETE instead of TRUNCATE on purpose: TRUNCATE would commit the transaction in the middle of the step.
     */
    public void deleteAllStats() {
        dwh.update("delete from unit_event_daily");
        dwh.update("delete from fact_event");
        dwh.update("delete from unit_stats");
        dwh.update("delete from model_stats");
        dwh.update("delete from stats_etl_state");
    }

    /**
     * Removes unit_stats rows of units that no longer exist (not in dim_unit, which step 1 copied from the source).
     * Returns how many were removed.
     */
    public int deleteStatsOfRemovedUnits() {
        return dwh.update("delete s from unit_stats s left join dim_unit u on u.id = s.unit_id where u.id is null");
    }

    // ------------------------------------------------------------------ unit_event_daily

    /**
     * Extract, transform and load: the source events with an id in (fromId, toId] are grouped by unit, day and
     * event name in the source database, and the groups are added to unit_event_daily in the data warehouse
     * (a new row, or added to the existing one). Every event with a source is counted, so a new component never
     * needs a rebuild. The write joins the caller's data warehouse transaction; the read is a plain query.
     *
     * @return number of (unit, day, event name) groups added
     */
    public int addEventsToDaily(long fromId, long toId) {
        List<Object[]> groups = source.query("""
                select e.unit_id, date(e.event_time) as event_date, e.source, count(*) as event_count
                from event e
                where e.id > ? and e.id <= ? and e.source is not null
                group by e.unit_id, date(e.event_time), e.source
                """,
                (rs, rowNum) -> new Object[] {
                        rs.getLong("unit_id"), rs.getObject("event_date", LocalDate.class),
                        rs.getString("source"), rs.getLong("event_count")},
                fromId, toId);
        if (groups.isEmpty()) {
            return 0;
        }
        dwh.batchUpdate("""
                insert into unit_event_daily (unit_id, event_date, source, event_count)
                values (?, ?, ?, ?)
                on duplicate key update event_count = unit_event_daily.event_count + values(event_count)
                """, groups, DAILY_BATCH_SIZE, (ps, g) -> {
                    ps.setLong(1, (Long) g[0]);
                    ps.setObject(2, g[1]);
                    ps.setString(3, (String) g[2]);
                    ps.setLong(4, (Long) g[3]);
                });
        return groups.size();
    }

    /**
     * Copies the source events with an id in (fromId, toId] unchanged into fact_event (data warehouse), in steps of
     * {@link #COPY_ID_STEP} ids. An event that is already there (same id) is skipped, so it is safe after
     * db/migrate_events_to_dwh.sql. The write joins the caller's data warehouse transaction.
     *
     * @return number of events read from the source
     */
    public int copyEvents(long fromId, long toId) {
        int copied = 0;
        for (long from = fromId; from < toId; from += COPY_ID_STEP) {
            long to = Math.min(toId, from + COPY_ID_STEP);
            List<Object[]> rows = source.query("""
                    select id, unit_id, event_time, type, placeholder, source
                    from event where id > ? and id <= ?
                    """,
                    (rs, rowNum) -> new Object[] {
                            rs.getLong("id"), rs.getLong("unit_id"), rs.getObject("event_time", LocalDateTime.class),
                            rs.getString("type"), rs.getString("placeholder"), rs.getString("source")},
                    from, to);
            if (!rows.isEmpty()) {
                dwh.batchUpdate("""
                        insert ignore into fact_event (id, unit_id, event_time, type, placeholder, source)
                        values (?, ?, ?, ?, ?, ?)
                        """, rows);
            }
            copied += rows.size();
        }
        return copied;
    }

    // ------------------------------------------------------------------ unit_stats

    /**
     * Reader query of the unit_stats step (data warehouse): every unit of dim_unit with its faults
     * (dim_event_source.category = 'FAULT') from unit_event_daily.
     * counting_from is the later of the creation date and the start of the day after the newest reset (unit_reset);
     * the window never starts before it, so a reset unit is counted as if it were new.
     * Parameters: {@link #unitTotalsArgs}.
     */
    public String unitTotalsSql() {
        return """
                select x.unit_id, x.unit_type_id, x.counting_from,
                       coalesce(sum(case when d.event_date >= date(greatest(?, coalesce(x.counting_from, ?)))
                                          and d.event_date <= ?
                                         then d.event_count else 0 end), 0) as faults_in_window,
                       coalesce(sum(d.event_count), 0) as total_faults,
                       max(d.event_date) as last_fault_date
                from (
                    select u.id as unit_id, u.unit_type_id,
                           case when r.reset_from is not null
                                     and (u.creation_date is null or r.reset_from > u.creation_date)
                                then r.reset_from else u.creation_date end as counting_from
                    from dim_unit u
                    left join (select unit_id, timestamp(date(max(reset_at)) + interval 1 day) as reset_from
                               from unit_reset group by unit_id) r on r.unit_id = u.id
                ) x
                left join unit_event_daily d on d.unit_id = x.unit_id and d.source in (%s)
                group by x.unit_id, x.unit_type_id, x.counting_from
                order by x.unit_id
                """.formatted(DWH_FAULT_SOURCES_SQL);
    }

    /** Parameters of {@link #unitTotalsSql()}: start of the longest window (now - window-days) twice, today. */
    public Object[] unitTotalsArgs(LocalDateTime windowStart, LocalDate today) {
        return new Object[] {windowStart, windowStart, today};
    }

    /** Inserts or replaces the rows of the given units. */
    public void saveUnitStats(List<? extends UnitStats> rows) {
        dwh.batchUpdate("""
                insert into unit_stats (unit_id, unit_type_id, window_start, exposure_days, faults_in_window,
                                        rate_per_day, in_baseline, total_faults, last_fault_date, computed_at)
                values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                on duplicate key update unit_type_id = values(unit_type_id), window_start = values(window_start),
                    exposure_days = values(exposure_days), faults_in_window = values(faults_in_window),
                    rate_per_day = values(rate_per_day), in_baseline = values(in_baseline),
                    total_faults = values(total_faults), last_fault_date = values(last_fault_date),
                    computed_at = values(computed_at)
                """,
                rows.stream().map(r -> new Object[] {
                        r.unitId(), r.unitTypeId(), r.windowStart(), r.exposureDays(), r.faultsInWindow(),
                        r.ratePerDay(), r.inBaseline(), r.totalFaults(), r.lastFaultDate(), r.computedAt()})
                        .toList());
    }

    // ------------------------------------------------------------------ model_stats

    /** A model as listed in dim_unit_type. */
    public record Model(long id, String name) {
    }

    /** What model_stats needs of one unit_stats row. */
    public record UnitRate(long unitTypeId, double ratePerDay, boolean inBaseline, int faultsInWindow) {
    }

    public List<Model> loadModels() {
        return dwh.query("select id, model_name from dim_unit_type order by id",
                (rs, rowNum) -> new Model(rs.getLong("id"), rs.getString("model_name")));
    }

    public List<UnitRate> loadUnitRates() {
        return dwh.query("select unit_type_id, rate_per_day, in_baseline, faults_in_window from unit_stats",
                (rs, rowNum) -> new UnitRate(rs.getLong("unit_type_id"), rs.getDouble("rate_per_day"),
                        rs.getBoolean("in_baseline"), rs.getInt("faults_in_window")));
    }

    /** Replaces the whole model_stats table (one transaction, so a reader never sees it half full). */
    public void replaceModelStats(List<ModelStats> rows) {
        dwh.update("delete from model_stats");
        dwh.batchUpdate("""
                insert into model_stats (unit_type_id, model_name, window_days, unit_count, baseline_unit_count,
                                         faults_in_window, median_rate_per_day, mean_rate_per_day, computed_at)
                values (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                rows.stream().map(r -> new Object[] {
                        r.unitTypeId(), r.modelName(), r.windowDays(), r.unitCount(), r.baselineUnitCount(),
                        r.faultsInWindow(), r.medianRatePerDay(), r.meanRatePerDay(), r.computedAt()})
                        .toList());
    }
}
