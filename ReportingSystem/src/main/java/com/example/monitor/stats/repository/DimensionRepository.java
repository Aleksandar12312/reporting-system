package com.example.monitor.stats.repository;

import java.sql.ResultSetMetaData;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import com.example.monitor.config.DataSourceConfig;

/**
 * Copies the small source tables into their dim_ copies in the data warehouse (db/schema_dim.sql).
 * Every row read from the source is inserted or updated with synced_at = the time of this run; afterwards every
 * dim_ row with another synced_at is no longer in the source and is deleted. Called inside one transaction of the
 * data warehouse, so a reader never sees a half copied table.
 */
@Repository
@ConditionalOnProperty(prefix = "stats", name = "enabled", havingValue = "true", matchIfMissing = true)
public class DimensionRepository {

    /** One copied table: how to read it from the source and how to write it into the data warehouse. */
    public record Copy(String table, String selectSql, String upsertSql) {
    }

    private static final List<Copy> COPIES = List.of(
            new Copy("dim_unit_type",
                    "select id, model_name from unit_type",
                    """
                    insert into dim_unit_type (id, model_name, synced_at) values (?, ?, ?)
                    on duplicate key update model_name = values(model_name), synced_at = values(synced_at)
                    """),
            new Copy("dim_location",
                    "select l.id, l.name, a.city, a.country_code from location l join address a on a.id = l.address_id",
                    """
                    insert into dim_location (id, name, city, country_code, synced_at) values (?, ?, ?, ?, ?)
                    on duplicate key update name = values(name), city = values(city),
                        country_code = values(country_code), synced_at = values(synced_at)
                    """),
            new Copy("dim_unit",
                    "select id, serial_number, unit_type_id, location_id, creation_date from unit",
                    """
                    insert into dim_unit (id, serial_number, unit_type_id, location_id, creation_date, synced_at)
                    values (?, ?, ?, ?, ?, ?)
                    on duplicate key update serial_number = values(serial_number),
                        unit_type_id = values(unit_type_id), location_id = values(location_id),
                        creation_date = values(creation_date), synced_at = values(synced_at)
                    """),
            new Copy("dim_event_source",
                    "select source, code, category, description, part from event_source",
                    """
                    insert into dim_event_source (source, code, category, description, part, synced_at)
                    values (?, ?, ?, ?, ?, ?)
                    on duplicate key update code = values(code), category = values(category),
                        description = values(description), part = values(part), synced_at = values(synced_at)
                    """));

    private final JdbcTemplate source;
    private final JdbcTemplate dwh;

    public DimensionRepository(@Qualifier(DataSourceConfig.SOURCE_JDBC) JdbcTemplate source,
                               @Qualifier(DataSourceConfig.DWH_JDBC) JdbcTemplate dwh) {
        this.source = source;
        this.dwh = dwh;
    }

    /**
     * Copies one table. {@code syncedAt} must have whole seconds (a DATETIME column has no fractions), otherwise
     * the stored value would differ from it and the rows just copied would be deleted.
     *
     * @return rows copied and rows deleted
     */
    public int[] copy(Copy copy, LocalDateTime syncedAt) {
        List<Object[]> rows = source.query(copy.selectSql(), (rs, rowNum) -> {
            ResultSetMetaData meta = rs.getMetaData();
            int columns = meta.getColumnCount();
            Object[] row = new Object[columns + 1];
            for (int i = 0; i < columns; i++) {
                row[i] = rs.getObject(i + 1);
            }
            row[columns] = syncedAt;
            return row;
        });
        if (!rows.isEmpty()) {
            dwh.batchUpdate(copy.upsertSql(), new ArrayList<>(rows));
        }
        int deleted = dwh.update("delete from " + copy.table() + " where synced_at <> ?", syncedAt);
        return new int[] {rows.size(), deleted};
    }

    public List<Copy> copies() {
        return COPIES;
    }
}
