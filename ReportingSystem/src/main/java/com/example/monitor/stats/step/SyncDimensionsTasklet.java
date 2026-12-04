package com.example.monitor.stats.step;

import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.batch.core.StepContribution;
import org.springframework.batch.core.scope.context.ChunkContext;
import org.springframework.batch.core.step.tasklet.Tasklet;
import org.springframework.batch.repeat.RepeatStatus;

import com.example.monitor.stats.config.StatsJobConfig;
import com.example.monitor.stats.repository.DimensionRepository;

/**
 * Step 1 of the job: copies the small source tables (unit_type, location with its address, unit, event_source)
 * into dim_unit_type, dim_location, dim_unit and dim_event_source in the data warehouse.
 * The later steps and the REST API read these copies instead of the source. A unit removed from the source is
 * removed from dim_unit too, and step 2 then removes its statistics.
 * All four tables are copied in one transaction of the data warehouse.
 */
public class SyncDimensionsTasklet implements Tasklet {

    private static final Logger log = LoggerFactory.getLogger(SyncDimensionsTasklet.class);

    private final DimensionRepository dimensions;

    public SyncDimensionsTasklet(DimensionRepository dimensions) {
        this.dimensions = dimensions;
    }

    @Override
    public RepeatStatus execute(StepContribution contribution, ChunkContext chunkContext) {
        LocalDateTime runAt = chunkContext.getStepContext().getStepExecution()
                .getJobParameters().getLocalDateTime(StatsJobConfig.RUN_AT);
        sync(runAt);
        return RepeatStatus.FINISHED;
    }

    void sync(LocalDateTime runAt) {
        // Whole seconds: the synced_at column (DATETIME) keeps no fractions
        LocalDateTime syncedAt = runAt.truncatedTo(ChronoUnit.SECONDS);
        for (DimensionRepository.Copy copy : dimensions.copies()) {
            int[] result = dimensions.copy(copy, syncedAt);
            log.info("{}: {} rows copied, {} removed", copy.table(), result[0], result[1]);
        }
    }
}
