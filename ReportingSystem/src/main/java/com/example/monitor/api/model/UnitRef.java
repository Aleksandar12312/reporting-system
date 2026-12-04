package com.example.monitor.api.model;

/**
 * A unit found by its serial number (GET /api/units/search). The front shows serialNumber to people and keeps
 * unitId only to build the URLs of the other calls (/api/units/{unitId}/...).
 *
 * @param unitId       internal id of the unit
 * @param serialNumber serial number (dim_unit.serial_number)
 * @param modelName    model of the unit
 * @param location     where the unit stands; null if unknown
 */
public record UnitRef(long unitId, String serialNumber, String modelName, UnitLocation location) {
}
