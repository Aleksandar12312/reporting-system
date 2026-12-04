package com.example.monitor.api.controller;

import java.util.List;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import com.example.monitor.api.dto.AckRequest;
import com.example.monitor.api.model.ComponentDaily;
import com.example.monitor.api.model.DailyFaults;
import com.example.monitor.api.model.FaultBreakdown;
import com.example.monitor.api.model.FaultRanking;
import com.example.monitor.api.model.IssueAck;
import com.example.monitor.api.model.Tier;
import com.example.monitor.api.model.UnitEvent;
import com.example.monitor.api.model.UnitRef;
import com.example.monitor.api.model.UnitReset;
import com.example.monitor.api.model.UnitScore;
import com.example.monitor.api.service.UnitQueryService;

/**
 * REST access to the unit statistics. The numbers are as fresh as the last run of the statistics job
 * (every 5 minutes), also the event lists. The only calls that write are the "mark as OK" and
 * "reset" POSTs.
 *
 * <ul>
 *   <li>GET /api/units/scores: every unit, highest ratio first</li>
 *   <li>GET /api/units/problematic: WATCH and CRITICAL units; optional ?tier=CRITICAL or ?tier=WATCH</li>
 *   <li>GET /api/units/worst?limit=10: the worst units, CRITICAL first</li>
 *   <li>GET /api/units/search?serial=MCH-01&amp;limit=20: units whose serial number starts with the text
 *       (unitId, serialNumber, modelName), for a search field</li>
 *   <li>GET /api/units/by-serial?serial=MCH-01005: one unit by its exact serial number (same as GET /{unitId})</li>
 *   <li>GET /api/units/top-by-fault?fault=JAMMED&amp;limit=10: units with the most faults of one kind</li>
 *   <li>GET /api/units/{unitId}: one unit (404 if it is unknown)</li>
 *   <li>GET /api/units/{unitId}/faults: faults of one unit by component and fault name</li>
 *   <li>GET /api/units/{unitId}/daily-faults: faults of one unit per day in its window, with the model median
 *       and the WATCH and CRITICAL lines (for a chart)</li>
 *   <li>GET /api/units/{unitId}/components/{component}/daily: one component of one unit per day (e.g. share of
 *       rejected notes), with the model median and the PROBLEM line (for a chart)</li>
 *   <li>GET /api/units/{unitId}/fault-events?limit=100: newest fault events of one unit</li>
 *   <li>GET /api/units/{unitId}/events?limit=100: newest events of one unit, of every kind</li>
 *   <li>POST /api/units/{unitId}/issues/{component}/ack: mark one component (ranking.components, e.g. SCANNER)
 *       of a unit as OK</li>
 *   <li>POST /api/units/{unitId}/issues/ack: mark every component that has a problem as OK</li>
 *   <li>GET /api/units/{unitId}/issues/history?limit=50: every "marked OK" of a unit, newest first</li>
 *   <li>POST /api/units/{unitId}/reset: count the unit as if it were new from tomorrow (tier and components)</li>
 *   <li>GET /api/units/{unitId}/resets?limit=50: every reset of a unit, newest first</li>
 * </ul>
 *
 * A wrong parameter (unknown tier or fault, limit outside 1..1000, text instead of a number) gives status 400;
 * see {@link GlobalExceptionHandler}.
 */
@RestController
@RequestMapping("/api/units")
public class UnitsController {

    private final UnitQueryService service;

    public UnitsController(UnitQueryService service) {
        this.service = service;
    }

    @GetMapping("/scores")
    public List<UnitScore> scores() {
        return service.scoreAllUnits();
    }

    @GetMapping("/problematic")
    public List<UnitScore> problematic(@RequestParam(required = false) Tier tier) {
        List<UnitScore> flagged = service.findProblematicUnits();
        if (tier == null) {
            return flagged;
        }
        return flagged.stream().filter(score -> score.tier() == tier).toList();
    }

    @GetMapping("/worst")
    public List<UnitScore> worst(@RequestParam(defaultValue = "10") int limit) {
        return service.getWorstUnits(limit);
    }

    @GetMapping("/top-by-fault")
    public List<FaultRanking> topByFault(@RequestParam String fault, @RequestParam(defaultValue = "10") int limit) {
        return service.getTopUnitsByFault(fault, limit);
    }

    @GetMapping("/search")
    public List<UnitRef> search(@RequestParam String serial, @RequestParam(defaultValue = "20") int limit) {
        return service.searchUnits(serial, limit);
    }

    @GetMapping("/by-serial")
    public UnitScore bySerial(@RequestParam String serial) {
        return service.getUnitScoreBySerial(serial);
    }

    @GetMapping("/{unitId}")
    public UnitScore unit(@PathVariable long unitId) {
        return service.getUnitScore(unitId);
    }

    @GetMapping("/{unitId}/faults")
    public List<FaultBreakdown> faults(@PathVariable long unitId) {
        return service.getFaultBreakdown(unitId);
    }

    @GetMapping("/{unitId}/daily-faults")
    public DailyFaults dailyFaults(@PathVariable long unitId) {
        return service.getDailyFaults(unitId);
    }

    @GetMapping("/{unitId}/components/{component}/daily")
    public ComponentDaily componentDaily(@PathVariable long unitId, @PathVariable String component) {
        return service.getComponentDaily(unitId, component);
    }

    @GetMapping("/{unitId}/fault-events")
    public List<UnitEvent> faultEvents(@PathVariable long unitId, @RequestParam(defaultValue = "100") int limit) {
        return service.getUnitFaultEvents(unitId, limit);
    }

    @GetMapping("/{unitId}/events")
    public List<UnitEvent> events(@PathVariable long unitId, @RequestParam(defaultValue = "100") int limit) {
        return service.getUnitEvents(unitId, limit);
    }

    @PostMapping("/{unitId}/issues/{component}/ack")
    public UnitScore markOk(@PathVariable long unitId, @PathVariable String component,
                            @RequestBody(required = false) AckRequest body) {
        return service.markOk(unitId, component, body);
    }

    @PostMapping("/{unitId}/issues/ack")
    public UnitScore markAllOk(@PathVariable long unitId, @RequestBody(required = false) AckRequest body) {
        return service.markAllOk(unitId, body);
    }

    @PostMapping("/{unitId}/reset")
    public UnitScore reset(@PathVariable long unitId, @RequestBody(required = false) AckRequest body) {
        return service.resetUnit(unitId, body);
    }

    @GetMapping("/{unitId}/resets")
    public List<UnitReset> resetHistory(@PathVariable long unitId, @RequestParam(defaultValue = "50") int limit) {
        return service.getResetHistory(unitId, limit);
    }

    @GetMapping("/{unitId}/issues/history")
    public List<IssueAck> ackHistory(@PathVariable long unitId, @RequestParam(defaultValue = "50") int limit) {
        return service.getAckHistory(unitId, limit);
    }
}
