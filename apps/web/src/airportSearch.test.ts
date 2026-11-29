import type { AirportSummary } from '@towercab/shared';
import { describe, expect, it } from 'vitest';
import { fold, placeOf, searchAirports } from './airportSearch';

const airport = (
  icao: string,
  name: string,
  city: string,
  region: string,
  extra: Partial<AirportSummary> = {},
): AirportSummary => ({
  icao,
  name,
  city,
  region,
  iata: icao.slice(1),
  lat: 0,
  lon: 0,
  elevationFt: 0,
  defaultView: 'overhead',
  available: true,
  featured: false,
  size: 'medium',
  ...extra,
});

const LIST = [
  airport('KLAF', 'Purdue University Airport', 'West Lafayette', 'IN', { featured: true }),
  airport('KIND', 'Indianapolis International Airport', 'Indianapolis', 'IN', {
    featured: true,
    size: 'large',
  }),
  airport('KORD', "Chicago O'Hare International Airport", 'Chicago', 'IL', { size: 'large' }),
  airport('KMDW', 'Chicago Midway International Airport', 'Chicago', 'IL', { size: 'large' }),
  airport('KSPI', 'Abraham Lincoln Capital Airport', 'Springfield', 'IL'),
  airport('KSGF', 'Springfield-Branson National Airport', 'Springfield', 'MO'),
  airport('KSFF', 'Felts Field', 'Spokane', 'WA', { iata: 'SFF' }),
  airport('KDJT', 'President Donald J. Trump International Airport', 'West Palm Beach', 'FL', {
    iata: 'DJT',
  }),
];
const codes = (query: string, limit?: number) => searchAirports(LIST, query, limit).map((a) => a.icao);

describe('airport search', () => {
  it('finds an airport by its ICAO or IATA code, exact codes first', () => {
    expect(codes('KORD')).toEqual(['KORD']);
    expect(codes('ord')).toEqual(['KORD']);
    expect(codes('kind')[0]).toBe('KIND');
    // "SFF" is Felts Field's IATA code, and the start of KSFF.
    expect(codes('sff')).toEqual(['KSFF']);
  });

  it('finds airports by the start of a word in the name or the city', () => {
    expect(codes('chicago')).toEqual(['KMDW', 'KORD']);
    expect(codes("o'hare")).toEqual(['KORD']);
    expect(codes('hare')).toEqual(['KORD']);
    expect(codes('indianap')).toEqual(['KIND']);
    expect(codes('palm beach')).toEqual(['KDJT']);
  });

  it('needs every word to fit, and a state narrows it down', () => {
    expect(codes('springfield')).toEqual(['KSPI', 'KSGF']);
    expect(codes('springfield il')).toEqual(['KSPI']);
    expect(codes('springfield mo')).toEqual(['KSGF']);
    expect(codes('chicago midway')).toEqual(['KMDW']);
    expect(codes('chicago xyz')).toEqual([]);
  });

  it('puts listed airports first, then the larger ones', () => {
    // All four fit as well as each other: Indianapolis is listed, Midway and O'Hare are large.
    expect(codes('international')).toEqual(['KIND', 'KMDW', 'KORD', 'KDJT']);
    expect(codes('west')).toEqual(['KLAF', 'KDJT']);
  });

  it('finds part of a word only from three letters on, and nothing for nothing', () => {
    expect(codes('nap')).toEqual(['KIND']);
    expect(codes('na')).toEqual(['KSGF']);
    expect(codes('')).toEqual([]);
    expect(codes('  ,  ')).toEqual([]);
    expect(codes('airport', 3)).toHaveLength(3);
  });

  it('ignores case and accents', () => {
    expect(fold('Zürich')).toBe('zurich');
    const zurich = [airport('LSZH', 'Zürich Airport', 'Zürich', 'ZH')];
    expect(searchAirports(zurich, 'zurich').map((a) => a.icao)).toEqual(['LSZH']);
    expect(searchAirports(zurich, 'ZÜRICH').map((a) => a.icao)).toEqual(['LSZH']);
  });

  it('writes the place as city and state', () => {
    expect(placeOf({ city: 'Chicago', region: 'IL' })).toBe('Chicago, IL');
    expect(placeOf({ city: null, region: 'IL' })).toBe('IL');
    expect(placeOf({ city: null, region: null })).toBe('');
    expect(placeOf({ city: 'Singapore', region: '04' })).toBe('Singapore');
  });
});
