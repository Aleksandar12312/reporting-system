package com.example.monitor.api.model;

/**
 * Where a unit stands (dim_location, the copy of location joined with address). Part of every unit the REST API
 * returns; null when the unit's location is not in dim_location.
 *
 * @param id          id of the location
 * @param name        name of the site
 * @param city        city
 * @param countryCode country, two letters (ISO 3166-1, e.g. RS)
 */
public record UnitLocation(long id, String name, String city, String countryCode) {
}
