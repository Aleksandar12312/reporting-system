-- One-time copy of every event from the source database to the data warehouse table fact_event.
-- Run it by hand (e.g. in Workbench) once, after the application has started at least once with the new
-- version (it creates fact_event). Both schemas must be on the same MySQL server.
--
-- Safe to run more than once and safe while the application runs: an event that is already copied is skipped
-- (same id). Events newer than this copy are copied by the statistics job itself.
-- With ~600,000 events it takes some seconds.

CREATE TABLE IF NOT EXISTS mock_lincstation_dwh.fact_event (
    id           BIGINT       NOT NULL,
    unit_id      BIGINT       NOT NULL,
    event_time   DATETIME     NOT NULL,
    type         VARCHAR(40)  NULL,
    placeholder  VARCHAR(40)  NULL,
    source       VARCHAR(40)  NULL,
    PRIMARY KEY (id),
    KEY idx_fe_unit_time (unit_id, event_time),
    KEY idx_fe_source (source)
) ENGINE = InnoDB;

INSERT IGNORE INTO mock_lincstation_dwh.fact_event (id, unit_id, event_time, type, placeholder, source)
SELECT id, unit_id, event_time, type, placeholder, source
FROM mock_lincstation.event;

-- Check: both numbers must be the same (or the second a bit higher if the job copied new events meanwhile)
SELECT (SELECT COUNT(*) FROM mock_lincstation.event)          AS events_source,
       (SELECT COUNT(*) FROM mock_lincstation_dwh.fact_event) AS events_dwh;
