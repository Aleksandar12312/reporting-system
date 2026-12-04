package com.example.monitor.config;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * At startup, logs which schema each connection reaches, so you can see that both databases work.
 * Never stops the application: a database that cannot be reached is only logged.
 * The dwh URL has createDatabaseIfNotExist=true, so this first connection also creates the empty dwh schema.
 */
@Component
public class DwhConnectionCheck {

    private static final Logger log = LoggerFactory.getLogger(DwhConnectionCheck.class);

    private final JdbcTemplate source;
    private final JdbcTemplate dwh;

    public DwhConnectionCheck(@Qualifier(DataSourceConfig.SOURCE_JDBC) JdbcTemplate source,
                              @Qualifier(DataSourceConfig.DWH_JDBC) JdbcTemplate dwh) {
        this.source = source;
        this.dwh = dwh;
    }

    @EventListener(ApplicationReadyEvent.class)
    public void check() {
        log.info("Source database: {}", schemaOf(source, "source"));
        log.info("Data warehouse:  {}", schemaOf(dwh, "dwh"));
    }

    private static String schemaOf(JdbcTemplate jdbc, String name) {
        try {
            return jdbc.queryForObject("select database()", String.class);
        } catch (RuntimeException e) {
            log.warn("The {} database cannot be reached: {}", name, e.getMessage());
            return "NOT REACHABLE";
        }
    }
}
