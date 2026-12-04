package com.example.monitor.config;

import javax.sql.DataSource;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.stereotype.Component;

/**
 * On start: creates every table of the data warehouse that is missing. Never removes data
 * (every script uses CREATE TABLE IF NOT EXISTS).
 *
 * <ul>
 *   <li>db/schema_stats.sql: unit_event_daily, unit_stats, model_stats, stats_etl_state (filled by the job)</li>
 *   <li>db/schema_issues.sql: unit_issue_ack, unit_reset (what users did, written by the REST API)</li>
 *   <li>db/schema_dim.sql: dim_unit, dim_unit_type, dim_location, dim_event_source (copies of the source)</li>
 *   <li>db/schema_events.sql: fact_event (copy of every source event, filled by the job)</li>
 * </ul>
 *
 * A failure is only logged; the statistics job tries to create the tables again before its first run.
 */
@Component
public class DwhSchemaInitializer implements ApplicationRunner {

    public static final String[] SCRIPTS = {"db/schema_stats.sql", "db/schema_issues.sql", "db/schema_dim.sql",
            "db/schema_events.sql"};

    private static final Logger log = LoggerFactory.getLogger(DwhSchemaInitializer.class);

    private final DataSource dwh;

    public DwhSchemaInitializer(@Qualifier("dwhDataSource") DataSource dwh) {
        this.dwh = dwh;
    }

    @Override
    public void run(ApplicationArguments args) {
        try {
            ResourceDatabasePopulator populator = new ResourceDatabasePopulator();
            for (String script : SCRIPTS) {
                populator.addScript(new ClassPathResource(script));
            }
            populator.execute(dwh);
            log.info("Data warehouse tables are ready ({})", String.join(", ", SCRIPTS));
        } catch (RuntimeException e) {
            log.error("Could not create the data warehouse tables", e);
        }
    }
}
