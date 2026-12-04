-- Copies of the source tables in the data warehouse (MySQL 8, schema mock_lincstation_dwh).
-- The statistics job copies them from the source database (step syncDimensionsStep, phase 3 of the split),
-- so the REST API never has to read the source database. They are small (one row per model, site, unit
-- and event name), so the job copies them completely on every run.
--
-- The application runs this script itself on every start (com.example.monitor.config.DwhSchemaInitializer).
-- Every CREATE is CREATE TABLE IF NOT EXISTS: running it again never removes data.
-- No foreign keys, like the statistics tables: these rows only mirror the source.
-- synced_at: when the job last copied the row (UTC).

-- Copy of unit_type: the machine models (Duo, Pro, Recycler Max)
CREATE TABLE IF NOT EXISTS dim_unit_type (
    id          BIGINT       NOT NULL,
    model_name  VARCHAR(63)  NOT NULL,
    synced_at   DATETIME     NOT NULL,
    PRIMARY KEY (id)
) ENGINE = InnoDB;

-- Copy of location joined with its address: one row per site, with its city and country
CREATE TABLE IF NOT EXISTS dim_location (
    id            BIGINT        NOT NULL,
    name          VARCHAR(127)  NOT NULL,
    city          VARCHAR(63)   NOT NULL,
    country_code  CHAR(2)       NOT NULL,
    synced_at     DATETIME      NOT NULL,
    PRIMARY KEY (id)
) ENGINE = InnoDB;

-- Copy of unit: one machine
CREATE TABLE IF NOT EXISTS dim_unit (
    id             BIGINT       NOT NULL,
    serial_number  VARCHAR(31)  NOT NULL,
    unit_type_id   BIGINT       NOT NULL,
    location_id    BIGINT       NOT NULL,
    creation_date  DATETIME     NOT NULL,
    synced_at      DATETIME     NOT NULL,
    PRIMARY KEY (id),
    KEY idx_du_serial_number (serial_number),
    KEY idx_du_unit_type (unit_type_id),
    KEY idx_du_location (location_id)
) ENGINE = InnoDB;

-- Copy of event_source: every event name with its category (FAULT, WARNING ...) and component (part)
CREATE TABLE IF NOT EXISTS dim_event_source (
    source       VARCHAR(40)   NOT NULL,
    code         SMALLINT      NOT NULL,
    category     VARCHAR(10)   NOT NULL,
    description  VARCHAR(100)  NOT NULL,
    part         VARCHAR(20)   NOT NULL,
    synced_at    DATETIME      NOT NULL,
    PRIMARY KEY (source),
    KEY idx_des_category (category)
) ENGINE = InnoDB;
