import { UnitLocation } from '../core/models';

/** "Branch Belgrade · Belgrade, RS" – name, then city and country; null when nothing is known. */
export function locationText(unit: { location?: UnitLocation | null } | null | undefined): string | null {
  const loc = unit?.location;
  if (!loc) return null;
  const name = loc.name?.trim();
  const place = [loc.city?.trim(), loc.countryCode?.trim()].filter(Boolean).join(', ');
  const text = [name, place].filter(Boolean).join(' · ');
  return text || null;
}

/** "Belgrade, RS" (falls back to the name) – short form for tables. */
export function locationShort(unit: { location?: UnitLocation | null } | null | undefined): string | null {
  const loc = unit?.location;
  if (!loc) return null;
  const place = [loc.city?.trim(), loc.countryCode?.trim()].filter(Boolean).join(', ');
  return place || loc.name?.trim() || null;
}
