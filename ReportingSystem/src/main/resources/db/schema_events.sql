-- Copy of the source table event in the data warehouse (MySQL 8, schema mock_lincstation_dwh).
-- The statistics job copies every new event here (step unitEventDailyStep), in the same transaction in which it
-- counts it into unit_event_daily, so both always hold the same events.
-- The REST API reads the event lists of a unit (GET /api/units/{id}/events and /fault-events) from here,
-- so it never reads the source database.
--
-- The application runs this script itself on every start (com.example.monitor.config.DwhSchemaInitializer).
-- CREATE TABLE IF NOT EXISTS: running it again never removes data.
-- id is the id of the source event (not AUTO_INCREMENT), so a copy is never made twice.
-- No foreign keys, like the other data warehouse tables.
-- Events that existed before this table: db/migrate_events_to_dwh.sql (run it once by hand).

CREATE TABLE IF NOT EXISTS fact_event (
    id           BIGINT       NOT NULL,
    unit_id      BIGINT       NOT NULL,
    event_time   DATETIME     NOT NULL,   -- UTC
    type         VARCHAR(40)  NULL,
    placeholder  VARCHAR(40)  NULL,
    source       VARCHAR(40)  NULL,
    PRIMARY KEY (id),
    KEY idx_fe_unit_time (unit_id, event_time),
    KEY idx_fe_source (source)
) ENGINE = InnoDB;
