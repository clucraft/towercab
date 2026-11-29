import { EventEmitter } from 'node:events';
import {
  type AirportDetail,
  type AirportEntry,
  AirportEntrySchema,
  type AirportInfo,
  type AirportSize,
  type AirportSummary,
  type AirportTower,
  fieldElevationEllipsoidM,
  type LayoutCollection,
  publicAudioStations,
  type Runway,
} from '@towercab/shared';
import { geoidUndulationM } from './geoid';
import type { AirportLookupResult, AirportRecord, CatalogFilter } from './ourairports';
import { findTower } from './overpass';
import { timeZoneAt } from './timeZone';

/** Eye level in a tower cab sits a little below the top of the structure OSM gives the height of. */
const CAB_BELOW_TOP_M = 3;

/** Where the FAA publishes airport diagrams: the states and the territories, by ISO code. */
const FAA_COUNTRIES = new Set(['US', 'PR', 'VI', 'GU', 'AS', 'MP']);

export function defaultLinks(icao: string, country?: string | null): AirportInfo['links'] {
  return {
    liveatc: `https://www.liveatc.net/search/?icao=${icao}`,
    // The FAA has no stable per-airport diagram URL (the path changes every 28-day cycle), so this is the
    // search page. Put a direct link in config to override it.
    ...(country && FAA_COUNTRIES.has(country)
      ? { diagram: 'https://www.faa.gov/airports/runway_safety/diagrams/' }
      : {}),
    flightaware: `https://www.flightaware.com/live/airport/${icao}`,
  };
}

const SIZES: Record<string, AirportSize> = {
  large_airport: 'large',
  medium_airport: 'medium',
  small_airport: 'small',
};

function sizeOf(record: AirportRecord | undefined): AirportSize | null {
  return (record && SIZES[record.type]) ?? null;
}

/**
 * Merges what the config says about an airport with what OurAirports and OSM know. Config always wins.
 * Returns null when there is no position for the airport from either source.
 */
export function buildAirportInfo(
  entry: AirportEntry,
  record: AirportRecord | undefined,
  runways: Runway[],
  layout: LayoutCollection | null,
  geoid: (lat: number, lon: number) => number = geoidUndulationM,
  featured = true,
): AirportInfo | null {
  const lat = entry.lat ?? record?.lat;
  const lon = entry.lon ?? record?.lon;
  const elevationFt = entry.elevationFt ?? record?.elevationFt ?? null;
  if (lat === undefined || lon === undefined || elevationFt === null) return null;

  const undulation = geoid(lat, lon);
  let tower: AirportTower | null = null;
  if (entry.tower) {
    tower = { ...entry.tower, source: 'config' };
  } else if (layout) {
    const mapped = findTower(layout);
    if (mapped) {
      tower = { lat: mapped.lat, lon: mapped.lon, approximate: true, source: 'osm' };
      if (mapped.heightM != null) tower.heightM = Math.max(5, mapped.heightM - CAB_BELOW_TOP_M);
    }
  }

  return {
    icao: entry.icao,
    name: entry.name ?? record?.name ?? entry.icao,
    city: entry.city ?? record?.municipality ?? null,
    lat,
    lon,
    elevationFt,
    defaultView: entry.defaultView,
    available: true,
    featured,
    iata: record?.iata ?? null,
    region: record?.region ?? null,
    size: sizeOf(record),
    geoidUndulationM: Math.round(undulation * 100) / 100,
    elevationEllipsoidM: Math.round(fieldElevationEllipsoidM(elevationFt, undulation) * 100) / 100,
    timezone: entry.timezone ?? timeZoneAt(lat, lon),
    radiusNm: entry.radiusNm,
    ceilingFtAgl: entry.ceilingFtAgl,
    tower,
    runways,
    links: { ...defaultLinks(entry.icao, record?.country), ...entry.links },
    audio: publicAudioStations(entry.icao, entry.audio),
    sources: {
      airport: record ? 'ourairports' : 'config',
      layout: layout && layout.features.length > 0 ? 'osm' : null,
      layoutFetchedAt: layout && layout.features.length > 0 ? layout.fetchedAt : null,
    },
  };
}

export interface AirportLookup {
  lookup(icaos: string[], catalog?: CatalogFilter): Promise<AirportLookupResult>;
}

export interface LayoutSource {
  get(icao: string): Promise<LayoutCollection | null>;
  /** The layout if it is in memory; never reads the disk or asks Overpass. */
  peek(icao: string): LayoutCollection | null;
  onUpdate(listener: (icao: string, layout: LayoutCollection) => void): void;
}

/** The catalog as the airport service needs it. Off while `countries` is empty. */
export interface CatalogSettings extends CatalogFilter {
  radiusNm: number;
  ceilingFtAgl: number;
}

export interface AirportServiceEvents {
  /** The set of airports, or what is known about one of them, changed. */
  change: [];
}

/**
 * The server's view of its airports: those listed in the config file, and those the catalog adds. Listed
 * airports come first, in the order of the file, then the catalog's in the order of OurAirports' file.
 */
export class AirportService extends EventEmitter<AirportServiceEvents> {
  private entries = new Map<string, AirportEntry>();
  private featured = new Set<string>();
  private infos = new Map<string, AirportInfo>();
  /** The layout each airport was built with, so that `detail` knows when a newer one has to be taken in. */
  private builtWith = new Map<string, LayoutCollection | null>();
  private records = new Map<string, AirportRecord>();
  private runways = new Map<string, Runway[]>();
  private summaries: AirportSummary[] | null = null;
  private loading: Promise<void> = Promise.resolve();

  constructor(
    private readonly reference: AirportLookup,
    private readonly layouts: LayoutSource,
    private readonly log?: { warn(obj: object, msg: string): void },
  ) {
    super();
    // A layout that arrives later can carry the tower position.
    this.layouts.onUpdate((icao) => {
      void this.rebuild(icao).then(() => this.emit('change'));
    });
  }

  /**
   * Loads (or reloads) reference data for the listed airports and the catalog. Safe to call again after a
   * config change.
   */
  load(entries: AirportEntry[], catalog?: CatalogSettings): Promise<void> {
    this.loading = this.loading.then(async () => {
      const on = catalog && catalog.countries.length > 0 ? catalog : undefined;
      const found = await this.reference.lookup(
        entries.map((e) => e.icao),
        on,
      );
      const all = new Map<string, AirportEntry>();
      for (const entry of entries) all.set(entry.icao, entry);
      if (on) {
        for (const icao of found.catalog) {
          if (all.has(icao)) continue;
          all.set(
            icao,
            AirportEntrySchema.parse({ icao, radiusNm: on.radiusNm, ceilingFtAgl: on.ceilingFtAgl }),
          );
        }
      }
      this.entries = all;
      this.featured = new Set(entries.map((e) => e.icao));
      this.records = found.airports;
      this.runways = found.runways;
      const infos = new Map<string, AirportInfo>();
      const builtWith = new Map<string, LayoutCollection | null>();
      for (const entry of all.values()) {
        const featured = this.featured.has(entry.icao);
        // A listed airport's layout is read at once, and asked for when there is none. The catalog's are
        // left until someone opens the airport: the public Overpass server is not to be asked for hundreds.
        const layout = featured ? await this.layouts.get(entry.icao) : this.layouts.peek(entry.icao);
        const info = this.build(entry, layout);
        builtWith.set(entry.icao, layout);
        if (info) infos.set(entry.icao, info);
        else {
          this.log?.warn(
            { icao: entry.icao },
            'no reference data for this airport: set lat, lon and elevationFt in config, or check the OurAirports download',
          );
        }
      }
      this.infos = infos;
      this.builtWith = builtWith;
      this.summaries = null;
      this.emit('change');
    });
    return this.loading;
  }

  /** Every airport, listed ones first. The same array until something changes. */
  list(): AirportSummary[] {
    this.summaries ??= [...this.entries.values()].map((entry): AirportSummary => {
      const info = this.infos.get(entry.icao);
      if (info) {
        const {
          icao,
          name,
          city,
          lat,
          lon,
          elevationFt,
          defaultView,
          available,
          featured,
          iata,
          region,
          size,
        } = info;
        return {
          icao,
          name,
          city,
          lat,
          lon,
          elevationFt,
          defaultView,
          available,
          featured,
          iata,
          region,
          size,
        };
      }
      return {
        icao: entry.icao,
        name: entry.name ?? entry.icao,
        city: entry.city ?? null,
        lat: entry.lat ?? 0,
        lon: entry.lon ?? 0,
        elevationFt: entry.elevationFt ?? 0,
        defaultView: entry.defaultView,
        available: false,
        featured: this.featured.has(entry.icao),
        iata: null,
        region: null,
        size: null,
      };
    });
    return this.summaries;
  }

  get(icao: string): AirportInfo | undefined {
    return this.infos.get(icao);
  }

  /** Listed in the config file or added by the catalog. */
  has(icao: string): boolean {
    return this.entries.has(icao);
  }

  /** Listed in the config file. */
  isFeatured(icao: string): boolean {
    return this.featured.has(icao);
  }

  /** How many airports the catalog adds to the listed ones. */
  get catalogSize(): number {
    return this.entries.size - this.featured.size;
  }

  async detail(icao: string): Promise<AirportDetail | undefined> {
    if (!this.infos.has(icao)) return undefined;
    const found = await this.layouts.get(icao);
    // A catalog airport was built without its layout. Once there is one (from the disk, or a later fetch),
    // the airport is built again, as the layout can carry the tower position.
    if (found !== (this.builtWith.get(icao) ?? null)) await this.rebuild(icao);
    const info = this.infos.get(icao);
    if (!info) return undefined;
    const layout = found && found.features.length > 0 ? found : null;
    return {
      ...info,
      // The layout can arrive after the airport was built; describe what is being returned now.
      sources: { ...info.sources, layout: layout ? 'osm' : null, layoutFetchedAt: layout?.fetchedAt ?? null },
      layout,
    };
  }

  private build(entry: AirportEntry, layout: LayoutCollection | null): AirportInfo | null {
    return buildAirportInfo(
      entry,
      this.records.get(entry.icao),
      this.runways.get(entry.icao) ?? [],
      layout,
      geoidUndulationM,
      this.featured.has(entry.icao),
    );
  }

  private async rebuild(icao: string): Promise<void> {
    const entry = this.entries.get(icao);
    if (!entry) return;
    const layout = await this.layouts.get(icao);
    const info = this.build(entry, layout);
    this.builtWith.set(icao, layout);
    if (info) this.infos.set(icao, info);
    this.summaries = null;
  }
}
