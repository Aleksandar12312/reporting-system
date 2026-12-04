package com.example.monitor.api.controller;

import java.util.List;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import com.example.monitor.api.config.ComponentCatalog;
import com.example.monitor.api.model.ComponentUnit;
import com.example.monitor.api.model.IssueStatus;
import com.example.monitor.api.model.ModelStatsRow;
import com.example.monitor.api.model.Summary;
import com.example.monitor.api.service.UnitQueryService;

/**
 * Overview data that does not belong to one unit. Read-only.
 *
 * <ul>
 *   <li>GET /api/summary: tier counts, window days and the time of the last statistics run</li>
 *   <li>GET /api/models: one row per model (units, faults, median and mean rate)</li>
 *   <li>GET /api/components/{id}/units?status=&amp;limit=: the units of ONE component, highest ratio first,
 *       each with tier, faults, faults per day, model median and days (status default: PROBLEM, limit default 100)</li>
 *   <li>GET /api/fault-kinds: the fault kinds the system counts (event_source.category = 'FAULT')</li>
 *   <li>GET /api/components: the components that get their own message (ranking.components), in order</li>
 * </ul>
 */
@RestController
@RequestMapping("/api")
public class MetaController {

    private final UnitQueryService service;

    public MetaController(UnitQueryService service) {
        this.service = service;
    }

    @GetMapping("/summary")
    public Summary summary() {
        return service.getSummary();
    }

    @GetMapping("/models")
    public List<ModelStatsRow> models() {
        return service.getModels();
    }

    @GetMapping("/components")
    public List<ComponentCatalog.ComponentDefinition> components() {
        return service.getComponents();
    }

    @GetMapping("/components/{id}/units")
    public List<ComponentUnit> componentUnits(@PathVariable String id,
                                              @RequestParam(required = false) IssueStatus status,
                                              @RequestParam(defaultValue = "100") int limit) {
        return service.getComponentUnits(id, status, limit);
    }

    @GetMapping("/fault-kinds")
    public List<String> faultKinds() {
        return service.getFaultKinds();
    }
}
