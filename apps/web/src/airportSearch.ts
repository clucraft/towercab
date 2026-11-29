import type { AirportSummary } from '@towercab/shared';

/** Lower case and without accents, so that "Zürich" is found by typing "zurich". */
export function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

const words = (text: string): string[] =>
  fold(text)
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

interface Indexed {
  airport: AirportSummary;
  codes: string[];
  words: string[];
  region: string;
}

const SIZE_RANK: Record<string, number> = { large: 0, medium: 1, small: 2 };

/** The folded words of each list, worked out once per list the server sent. */
const indexes = new WeakMap<readonly AirportSummary[], Indexed[]>();

function indexOf(airports: readonly AirportSummary[]): Indexed[] {
  let index = indexes.get(airports);
  if (!index) {
    index = airports.map((airport) => ({
      airport,
      codes: [airport.icao, airport.iata ?? ''].map(fold).filter(Boolean),
      words: words(`${airport.name} ${airport.city ?? ''}`),
      region: fold(airport.region ?? ''),
    }));
    indexes.set(airports, index);
  }
  return index;
}

/** How well one typed word fits an airport: lower is better, null is not at all. */
function fit(entry: Indexed, token: string): number | null {
  if (entry.codes.includes(token)) return 0;
  if (entry.codes.some((code) => code.startsWith(token))) return 1;
  if (entry.words.some((word) => word.startsWith(token))) return 2;
  if (token === entry.region) return 3;
  if (token.length >= 3 && entry.words.some((word) => word.includes(token))) return 4;
  return null;
}

/**
 * Airports that fit what was typed, best first: by code (ICAO or IATA), by the start of a word in the name or
 * the city, by state, then anywhere in a word. Every word typed has to fit, so "springfield il" finds the one
 * in Illinois. Among equally good fits, airports listed in the config file come first, then larger ones.
 */
export function searchAirports(
  airports: readonly AirportSummary[],
  query: string,
  limit = 12,
): AirportSummary[] {
  const tokens = words(query);
  if (tokens.length === 0) return [];
  const found: { airport: AirportSummary; score: number }[] = [];
  for (const entry of indexOf(airports)) {
    let score = 0;
    for (const token of tokens) {
      const f = fit(entry, token);
      if (f === null) {
        score = -1;
        break;
      }
      score += f;
    }
    if (score >= 0) found.push({ airport: entry.airport, score });
  }
  found.sort(
    (a, b) =>
      a.score - b.score ||
      Number(b.airport.featured) - Number(a.airport.featured) ||
      (SIZE_RANK[a.airport.size ?? ''] ?? 3) - (SIZE_RANK[b.airport.size ?? ''] ?? 3) ||
      a.airport.name.localeCompare(b.airport.name),
  );
  return found.slice(0, limit).map((f) => f.airport);
}

/** "Chicago, IL", or what there is of it. */
export function placeOf(airport: Pick<AirportSummary, 'city' | 'region'>): string {
  // Some countries number their regions ("04" in Singapore): no help to anyone reading it.
  const region = airport.region && /^[A-Z]+$/i.test(airport.region) ? airport.region : null;
  return [airport.city, region].filter(Boolean).join(', ');
}
