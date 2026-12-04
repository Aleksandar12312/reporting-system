package com.example.monitor.api.service;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.example.monitor.api.config.ComponentCatalog.ComponentDefinition;
import com.example.monitor.config.DataSourceConfig;
import com.example.monitor.api.engine.IssueEngine.Counts;
import com.example.monitor.stats.config.StatsProperties;
import com.example.monitor.api.config.ComponentCatalog;
import com.example.monitor.api.config.RankingProperties;
import com.example.monitor.api.dto.AckRequest;
import com.example.monitor.api.engine.IssueEngine;
import com.example.monitor.api.engine.RankingEngine;
import com.example.monitor.api.exception.UnitNotFoundException;
import com.example.monitor.api.model.ComponentIssue;
import com.example.monitor.api.model.ComponentDaily;
import com.example.monitor.api.model.ComponentUnit;
import com.example.monitor.api.model.DailyFaults;
import com.example.monitor.api.model.FaultBreakdown;
import com.example.monitor.api.model.FaultRanking;
import com.example.monitor.api.model.IssueAck;
import com.example.monitor.api.model.IssueMetric;
import com.example.monitor.api.model.IssueStatus;
import com.example.monitor.api.model.ModelStatsRow;
import com.example.monitor.api.model.Summary;
import com.example.monitor.api.model.Tier;
import com.example.monitor.api.model.UnitEvent;
import com.example.monitor.api.model.UnitReset;
import com.example.monitor.api.model.UnitRef;
import com.example.monitor.api.model.UnitScore;
import com.example.monitor.api.repository.IssueRepository;
import com.example.monitor.api.repository.UnitReadRepository;

/**
 * What the REST controller calls. Read-only: it loads the numbers with {@link UnitReadRepository}
 * and lets {@link RankingEngine} decide the tiers and {@link IssueEngine} the component messages.
 * Bad parameters throw IllegalArgumentException (status 400).
 */
@Service
public class UnitQueryService {

    /** Largest page of events or ranking rows one call may ask for. */
    public static final int MAX_LIMIT = 1000;

    private final UnitReadRepository repository;
    private final StatsProperties stats;
    private final RankingEngine engine;
    private final IssueRepository issueRepository;
    private final IssueEngine issueEngine;
    private final RankingProperties ranking;
    private final ComponentCatalog catalog;

    public UnitQueryService(UnitReadRepository repository, StatsProperties stats, RankingProperties ranking,
                            IssueRepository issueRepository, ComponentCatalog catalog) {
        this.repository = repository;
        this.stats = stats;
        this.engine = new RankingEngine(ranking);
        this.ranking = ranking;
        this.issueRepository = issueRepository;
        this.issueEngine = new IssueEngine(ranking, stats.baselineMinDays());
        this.catalog = catalog;
    }

    /** Every unit, highest ratio first, with its component messages. */
    public List<UnitScore> scoreAllUnits() {
        Map<Long, List<ComponentIssue>> issues = evaluateIssues();
        return engine.score(repository.loadScoreRows()).stream()
                .map(s -> s.withIssues(issues.getOrDefault(s.unitId(), List.of())))
                .toList();
    }

    /** Component messages of every unit (the model medians need all units, also for one unit). */
    private Map<Long, List<ComponentIssue>> evaluateIssues() {
        Map<String, List<Counts>> counts = new LinkedHashMap<>();
        for (ComponentDefinition component : catalog.components()) {
            counts.put(component.id(), issueRepository.loadCounts(component));
        }
        return issueEngine.evaluate(issueRepository.loadUnitWindows(), counts, issueRepository.loadLastOks());
    }

    /**
     * Marks one component of a unit as OK; returns the unit as it is now.
     * 404 if the unit is unknown, 400 if the component is not in ranking.components.
     */
    public UnitScore markOk(long unitId, String component, AckRequest request) {
        getUnitScore(unitId);
        String id = catalog.require(component).id();
        String[] byAndNote = checkAck(request);
        issueRepository.insertAck(unitId, id, nowUtc(), byAndNote[0], byAndNote[1]);
        return getUnitScore(unitId);
    }

    /**
     * Marks every component of a unit that has a PROBLEM as OK (the others stay as they are, so their
     * counting is not restarted); returns the unit as it is now. 404 if the unit is unknown.
     */
    @Transactional(DataSourceConfig.DWH_TX)
    public UnitScore markAllOk(long unitId, AckRequest request) {
        UnitScore current = getUnitScore(unitId);
        String[] byAndNote = checkAck(request);
        LocalDateTime now = nowUtc();
        for (ComponentIssue issue : current.issues()) {
            if (issue.status() != IssueStatus.OK) {
                issueRepository.insertAck(unitId, issue.component(), now, byAndNote[0], byAndNote[1]);
            }
        }
        return getUnitScore(unitId);
    }

    /**
     * Resets a unit (e.g. after a service): from the day after today it is counted as if it were new, for the tier
     * and for every component, and it does not count in its model's median until it has enough history again.
     * No event is removed. Returns the unit as it is now (tier OK, every component OK). 404 if the unit is unknown.
     */
    @Transactional(DataSourceConfig.DWH_TX)
    public UnitScore resetUnit(long unitId, AckRequest request) {
        getUnitScore(unitId);
        String[] byAndNote = checkAck(request);
        LocalDateTime now = nowUtc();
        issueRepository.insertReset(unitId, now, byAndNote[0], byAndNote[1]);
        issueRepository.restartUnitStats(unitId, IssueRepository.countingFromReset(now), now);
        return getUnitScore(unitId);
    }

    /** Every reset of one unit, newest first. */
    public List<UnitReset> getResetHistory(long unitId, int limit) {
        checkLimit(limit);
        return issueRepository.loadResets(unitId, limit);
    }

    /** Every "marked OK" of one unit, newest first. */
    public List<IssueAck> getAckHistory(long unitId, int limit) {
        checkLimit(limit);
        return issueRepository.loadHistory(unitId, limit);
    }

    /** Checks the body of a "mark as OK" call; returns {by, note} trimmed (note may be null). */
    private static String[] checkAck(AckRequest request) {
        String by = request == null || request.by() == null ? "" : request.by().trim();
        if (by.isEmpty()) {
            throw new IllegalArgumentException("Field 'by' is required (who does it)");
        }
        if (by.length() > 100) {
            throw new IllegalArgumentException("Field 'by' must be at most 100 characters");
        }
        String note = request.note() == null || request.note().isBlank() ? null : request.note().trim();
        if (note != null && note.length() > 500) {
            throw new IllegalArgumentException("Field 'note' must be at most 500 characters");
        }
        return new String[] {by, note};
    }

    private static LocalDateTime nowUtc() {
        return LocalDateTime.now(ZoneOffset.UTC);
    }

    /** One unit; throws {@link UnitNotFoundException} (status 404) if it has no row in unit_stats. */
    public UnitScore getUnitScore(long unitId) {
        List<UnitScore> scores = engine.score(repository.loadScoreRows(unitId));
        if (scores.isEmpty()) {
            throw new UnitNotFoundException(unitId);
        }
        return scores.get(0).withIssues(evaluateIssues().getOrDefault(unitId, List.of()));
    }

    /** One unit by its exact serial number; 404 if no unit has it, 400 if it is empty. */
    public UnitScore getUnitScoreBySerial(String serialNumber) {
        String serial = checkSerial(serialNumber);
        long unitId = repository.findUnitIdBySerial(serial).orElseThrow(() -> new UnitNotFoundException(serial));
        return getUnitScore(unitId);
    }

    /** Units whose serial number starts with the given text (for a search field), at most {@code limit}. */
    public List<UnitRef> searchUnits(String serialPrefix, int limit) {
        checkLimit(limit);
        return repository.searchBySerial(checkSerial(serialPrefix), limit);
    }

    /** Trimmed serial number; 400 if it is empty or longer than the column (31). */
    private static String checkSerial(String serialNumber) {
        String serial = serialNumber == null ? "" : serialNumber.trim();
        if (serial.isEmpty()) {
            throw new IllegalArgumentException("Parameter 'serial' must not be empty");
        }
        if (serial.length() > 31) {
            throw new IllegalArgumentException("Parameter 'serial' must be at most 31 characters");
        }
        return serial;
    }

    /** Tier counts, window days and the time of the last statistics run. */
    public Summary getSummary() {
        List<UnitScore> scores = scoreAllUnits();
        Map<Tier, Integer> tiers = new EnumMap<>(Tier.class);
        for (Tier tier : Tier.values()) {
            tiers.put(tier, 0);
        }
        Map<String, Integer> issues = new LinkedHashMap<>();
        for (ComponentDefinition component : catalog.components()) {
            issues.put(component.id(), 0);
        }
        for (UnitScore score : scores) {
            tiers.merge(score.tier(), 1, Integer::sum);
            for (ComponentIssue issue : score.issues()) {
                if (issue.status() != IssueStatus.OK && issues.containsKey(issue.component())) {
                    issues.merge(issue.component(), 1, Integer::sum);
                }
            }
        }
        return new Summary(repository.loadLastComputedAt(), stats.windowDays(), scores.size(), tiers, issues);
    }

    /** One row per model. */
    public List<ModelStatsRow> getModels() {
        return repository.loadModelStats();
    }

    /** The components that get their own message (ranking.components), with their resolved event names. */
    public List<ComponentDefinition> getComponents() {
        return catalog.components();
    }

    /**
     * The units of ONE component, highest ratio of that component first, each with everything a row of the list
     * shows (tier, faults, faults per day, model median, days), so the front needs no GET /api/units/{id} per row.
     * Built from one scoring of all units (the same few queries as one GET /api/units/{id}), not one per row.
     *
     * @param componentId id from ranking.components, in any letter case; unknown: IllegalArgumentException (400)
     * @param status      only units in this state; null = only units with a problem (PROBLEM)
     * @param limit       at most this many units (1..1000)
     */
    public List<ComponentUnit> getComponentUnits(String componentId, IssueStatus status, int limit) {
        checkLimit(limit);
        String id = catalog.require(componentId).id();
        List<ComponentUnit> rows = new ArrayList<>();
        for (UnitScore score : scoreAllUnits()) {
            ComponentIssue issue = score.issues().stream()
                    .filter(i -> i.component().equals(id))
                    .findFirst()
                    .orElse(null);
            if (issue != null && (status == null ? issue.status() != IssueStatus.OK : issue.status() == status)) {
                rows.add(ComponentUnit.of(score, issue));
            }
        }
        return rows.stream()
                .sorted(Comparator
                        .comparing((ComponentUnit u) -> u.issue().ratio(),
                                Comparator.nullsLast(Comparator.<Double>reverseOrder()))
                        .thenComparingLong(ComponentUnit::unitId))
                .limit(limit)
                .toList();
    }

    /** The fault kinds the system counts (event_source.category = 'FAULT'), alphabetical. */
    public List<String> getFaultKinds() {
        return repository.loadFaultKinds();
    }

    /** Only WATCH and CRITICAL units. */
    public List<UnitScore> findProblematicUnits() {
        return scoreAllUnits().stream().filter(UnitScore::isFlagged).toList();
    }

    /**
     * The N worst units: CRITICAL first, then WATCH, OK and NO_BASELINE; inside a tier the highest ratio first.
     * The tier comes first so that a new unit with one fault (a huge ratio but still OK) does not outrank a CRITICAL one.
     */
    public List<UnitScore> getWorstUnits(int limit) {
        checkLimit(limit);
        return scoreAllUnits().stream()
                .sorted(Comparator.comparing(UnitScore::tier))
                .limit(limit)
                .toList();
    }

    public List<FaultBreakdown> getFaultBreakdown(long unitId) {
        return repository.loadBreakdown(unitId);
    }

    /**
     * Faults of one unit per day over its window, with the model median and the WATCH and CRITICAL lines,
     * for a chart. 404 if the unit is unknown.
     */
    public DailyFaults getDailyFaults(long unitId) {
        RankingEngine.ScoreRow row = repository.loadScoreRows(unitId).stream().findFirst()
                .orElseThrow(() -> new UnitNotFoundException(unitId));
        UnitReadRepository.WindowDays window = repository.loadWindowDays(unitId)
                .orElseThrow(() -> new UnitNotFoundException(unitId));
        Map<LocalDate, Integer> faults = repository.loadDailyFaults(unitId);
        List<DailyFaults.Day> days = new ArrayList<>();
        for (LocalDate d = window.from(); !d.isAfter(window.to()); d = d.plusDays(1)) {
            days.add(new DailyFaults.Day(d, faults.getOrDefault(d, 0)));
        }
        Double median = row.modelMedianRate() == null || row.modelMedianRate() <= 0 ? null : row.modelMedianRate();
        return new DailyFaults(unitId, row.serialNumber(), row.modelName(), window.from(), window.to(), median,
                median == null ? null : median * ranking.watchRatio(),
                median == null ? null : median * ranking.criticalRatio(),
                row.ratePerDay(), days);
    }

    /**
     * One component of one unit per day over its window, with the model median, the PROBLEM line and the current
     * status, for a chart. 404 if the unit is unknown, 400 if the component is not in ranking.components.
     * The model median needs all units, but only this component is calculated (like the component list).
     */
    public ComponentDaily getComponentDaily(long unitId, String componentId) {
        ComponentDefinition component = catalog.require(componentId);
        RankingEngine.ScoreRow row = repository.loadScoreRows(unitId).stream().findFirst()
                .orElseThrow(() -> new UnitNotFoundException(unitId));
        UnitReadRepository.WindowDays window = repository.loadWindowDays(unitId)
                .orElseThrow(() -> new UnitNotFoundException(unitId));
        ComponentIssue issue = issueEngine.evaluateComponent(component.id(), issueRepository.loadUnitWindows(),
                issueRepository.loadCounts(component), issueRepository.loadLastOks(component.id())).get(unitId);
        boolean share = component.metric() == IssueMetric.SHARE;
        Map<LocalDate, int[]> counts = repository.loadDailyComponentCounts(unitId,
                share ? component.work() : List.of(), component.problems());
        List<ComponentDaily.Day> days = new ArrayList<>();
        for (LocalDate d = window.from(); !d.isAfter(window.to()); d = d.plusDays(1)) {
            int[] c = counts.getOrDefault(d, new int[] {0, 0});
            Double value = share ? (c[0] > 0 ? (double) c[1] / c[0] : null) : (double) c[1];
            days.add(new ComponentDaily.Day(d, c[0], c[1], value));
        }
        Double median = issue == null ? null : issue.modelMedian();
        return new ComponentDaily(unitId, row.serialNumber(), component.id(), component.metric(), window.from(),
                window.to(), median, median == null ? null : median * component.ratio(),
                issue == null ? null : issue.value(), issue == null ? IssueStatus.OK : issue.status(),
                issue == null ? null : issue.countingSince(), days);
    }

    /** Newest events of one unit, all kinds, over its whole history. */
    public List<UnitEvent> getUnitEvents(long unitId, int limit) {
        checkLimit(limit);
        return repository.loadEvents(unitId, false, limit);
    }

    /** Newest fault events of one unit (only event_source.category = 'FAULT'), over its whole history. */
    public List<UnitEvent> getUnitFaultEvents(long unitId, int limit) {
        checkLimit(limit);
        return repository.loadEvents(unitId, true, limit);
    }

    /**
     * Units with the most faults of one kind (e.g. JAMMED) in their window.
     *
     * @param fault the name of a fault (event_source.category = 'FAULT'), in any letter case
     */
    public List<FaultRanking> getTopUnitsByFault(String fault, int limit) {
        checkLimit(limit);
        if (fault == null || fault.isBlank()) {
            throw new IllegalArgumentException("Parameter 'fault' is required. Use one of " + repository.loadFaultKinds());
        }
        String normalized = fault.trim().toUpperCase(Locale.ROOT);
        List<String> kinds = repository.loadFaultKinds();
        if (!kinds.contains(normalized)) {
            throw new IllegalArgumentException("Unknown fault '" + fault + "'. Use one of " + kinds);
        }
        return repository.loadFaultRanking(normalized, limit);
    }

    private static void checkLimit(int limit) {
        if (limit < 1 || limit > MAX_LIMIT) {
            throw new IllegalArgumentException("limit must be between 1 and " + MAX_LIMIT);
        }
    }
}
