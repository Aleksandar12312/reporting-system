package com.example.monitor.config;

import javax.sql.DataSource;

import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.autoconfigure.batch.BatchDataSource;
import org.springframework.boot.autoconfigure.batch.BatchTransactionManager;
import org.springframework.boot.autoconfigure.jdbc.DataSourceProperties;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.JdbcTransactionManager;
import org.springframework.transaction.PlatformTransactionManager;

import com.zaxxer.hikari.HikariDataSource;

/**
 * The two databases of the application.
 *
 * <ul>
 *   <li><b>source</b> (app.datasource.source): the original database of the machines, with the table event,
 *       unit, unit_type, location, address and event_source. The mock writes here; the statistics job reads it.
 *       The REST API never reads it.</li>
 *   <li><b>dwh</b> (app.datasource.dwh, the primary one): the data warehouse. The statistics job fills it
 *       (also its BATCH_ metadata tables, {@link BatchDataSource}, {@link BatchTransactionManager}, and fact_event,
 *       the copy of every event) and the REST API reads everything from it and writes "marked OK" and "reset".</li>
 * </ul>
 *
 * dwh is the primary database, so a class that asks for a plain JdbcTemplate, DataSource or transaction manager
 * gets the data warehouse.
 *
 * A class that must use one database asks for it by name:
 * {@code @Qualifier(DataSourceConfig.SOURCE_JDBC) JdbcTemplate} or {@code @Qualifier(DataSourceConfig.DWH_JDBC) JdbcTemplate},
 * and the same for the transaction managers ({@link #SOURCE_TX}, {@link #DWH_TX}).
 *
 * Declaring the DataSource beans here switches Spring Boot's own single DataSource off,
 * so spring.datasource.* is not used any more. Declaring the transaction managers here switches Spring Boot's
 * own transaction manager off.
 */
@Configuration
public class DataSourceConfig {

    public static final String SOURCE_JDBC = "sourceJdbcTemplate";
    public static final String DWH_JDBC = "dwhJdbcTemplate";
    public static final String SOURCE_TX = "sourceTransactionManager";
    public static final String DWH_TX = "dwhTransactionManager";

    // ------------------------------------------------------------------ source

    @Bean
    @ConfigurationProperties("app.datasource.source")
    public DataSourceProperties sourceDataSourceProperties() {
        return new DataSourceProperties();
    }

    /** Pool settings (e.g. pool-name) come from app.datasource.source.hikari. */
    @Bean
    @ConfigurationProperties("app.datasource.source.hikari")
    public HikariDataSource sourceDataSource(
            @Qualifier("sourceDataSourceProperties") DataSourceProperties properties) {
        return properties.initializeDataSourceBuilder().type(HikariDataSource.class).build();
    }

    @Bean(SOURCE_JDBC)
    public JdbcTemplate sourceJdbcTemplate(@Qualifier("sourceDataSource") DataSource dataSource) {
        return new JdbcTemplate(dataSource);
    }

    /** Transactions on the source database: the mock generator. */
    @Bean(SOURCE_TX)
    public PlatformTransactionManager sourceTransactionManager(@Qualifier("sourceDataSource") DataSource dataSource) {
        return new JdbcTransactionManager(dataSource);
    }

    // ------------------------------------------------------------------ dwh (primary)

    @Bean
    @Primary
    @ConfigurationProperties("app.datasource.dwh")
    public DataSourceProperties dwhDataSourceProperties() {
        return new DataSourceProperties();
    }

    /**
     * Pool settings (e.g. pool-name) come from app.datasource.dwh.hikari.
     * Also the database of the Spring Batch metadata tables (BATCH_*).
     */
    @Bean
    @Primary
    @BatchDataSource
    @ConfigurationProperties("app.datasource.dwh.hikari")
    public HikariDataSource dwhDataSource(@Qualifier("dwhDataSourceProperties") DataSourceProperties properties) {
        return properties.initializeDataSourceBuilder().type(HikariDataSource.class).build();
    }

    @Bean(DWH_JDBC)
    @Primary
    public JdbcTemplate dwhJdbcTemplate(@Qualifier("dwhDataSource") DataSource dataSource) {
        return new JdbcTemplate(dataSource);
    }

    /** Transactions on the data warehouse: the REST API, every step of the statistics job and its BATCH_ metadata. */
    @Bean(DWH_TX)
    @Primary
    @BatchTransactionManager
    public PlatformTransactionManager dwhTransactionManager(@Qualifier("dwhDataSource") DataSource dataSource) {
        return new JdbcTransactionManager(dataSource);
    }
}
