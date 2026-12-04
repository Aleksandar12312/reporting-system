import { locationShort, locationText } from './location';

describe('locationText', () => {
  it('joins name, city and country', () => {
    expect(locationText({ location: { name: 'Mall Ušće', city: 'Belgrade', countryCode: 'RS' } })).toBe(
      'Mall Ušće · Belgrade, RS',
    );
  });

  it('is null when the backend sends nothing', () => {
    expect(locationText({})).toBeNull();
    expect(locationText({ location: null })).toBeNull();
    expect(locationText({ location: { name: ' ', city: null, countryCode: null } })).toBeNull();
  });

  it('has a short form for tables', () => {
    expect(locationShort({ location: { id: 1, name: 'Branch Belgrade', city: 'Belgrade', countryCode: 'RS' } })).toBe('Belgrade, RS');
    expect(locationShort({ location: { name: 'Depot 2', city: null, countryCode: null } })).toBe('Depot 2');
    expect(locationShort({ location: null })).toBeNull();
  });
});

