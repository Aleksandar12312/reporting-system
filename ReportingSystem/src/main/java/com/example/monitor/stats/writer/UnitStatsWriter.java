package com.example.monitor.stats.writer;

import org.springframework.batch.item.Chunk;
import org.springframework.batch.item.ItemWriter;
import com.example.monitor.stats.model.UnitStats;
import com.example.monitor.stats.repository.StatsRepository;

/** Step 4 of the job (writer): inserts or replaces the unit_stats rows of one chunk. */
public class UnitStatsWriter implements ItemWriter<UnitStats> {

    private final StatsRepository stats;

    public UnitStatsWriter(StatsRepository stats) {
        this.stats = stats;
    }

    @Override
    public void write(Chunk<? extends UnitStats> chunk) {
        if (!chunk.isEmpty()) {
            stats.saveUnitStats(chunk.getItems());
        }
    }
}
