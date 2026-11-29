# Adding an airport

An airport is one entry in `config.yaml`. Only its ICAO code is required:

```yaml
airports:
  - icao: KLAF
  - icao: KIND
  - icao: KORD # new
```

Save the file; the server notices within a few seconds and the airport appears in the switcher. No restart.

For each airport the server looks up the reference point, field elevation, name, city and runways in
[OurAirports](https://ourairports.com/data/) (downloaded once and refreshed weekly) and fetches the runway,
taxiway, apron and building outlines from OpenStreetMap through the Overpass API (once per airport, kept for a
week). The public Overpass servers are often busy; the server retries, and the page picks the layout up when it
arrives. Until then Schematic shows the runways from OurAirports only.

The code must be the one OurAirports knows the airport by (`KORD`, not `ORD`): its identifier, ICAO code or GPS
code, three or four letters or digits.

## Everything an entry can hold

```yaml
airports:
  - icao: KLAF
    # How much traffic to show.
    radiusNm: 6 # around the reference point (default 6, at most 40)
    ceilingFtAgl: 5000 # above field elevation (default 5000)

    # Which view the page opens with: tower | overhead | orbit | rwy-<designator>, e.g. rwy-10
    defaultView: tower

    # The control tower, for the Tower cab view.
    tower: { lat: 40.414761, lon: -86.933297, heightM: 23, approximate: true }

    # Override what OurAirports says. Rarely needed.
    name: Purdue University Airport
    city: West Lafayette
    # lat, lon, elevationFt: the reference point and field elevation

    # For the clock, sunrise and sunset in the side panel. Found from the position when left out.
    timezone: America/Indiana/Indianapolis

    # Override the links in the side panel (liveatc, diagram, flightaware). Outside the United States there is no
    # airport diagram unless you link one here.
    links:
      liveatc: "https://www.liveatc.net/search/?icao=KLAF"

    # Stations for the radio in the side panel, such as a receiver of your own. See RADIO.md.
    audio:
      - name: Purdue Tower
        frequency: "118.300"
        url: "http://192.168.1.20:8000/klaf-twr.mp3"
        proxy: true
```

### Radius and ceiling

The point of the scene is the traffic at the field: the pattern, arrivals, departures and the ground. A radius
of 6 to 10 NM and a ceiling of 5,000 to 8,000 ft keeps it to that. A larger area means more aircraft to draw
and, with the public data sources, nothing gained on the ground. With 25 NM and 18,000 ft (what the catalog
uses unless told otherwise) you also see arrivals being lined up and departures climbing out; aircraft on the
ground at other airports inside the radius are shown too. The server asks the data sources as often either way.

### The tower

The Tower cab view needs to know where the tower is. In order of preference the server uses:

1. `tower` in the config entry;
2. a tower mapped in OpenStreetMap inside the airport (`aeroway=control_tower`, `building=control_tower`, or
   `man_made=tower` with `tower:type=airport_control`), when there is one;
3. nothing: the Tower cab button is then switched off for that airport, with a note saying why.

To add one by hand you need a position and an eye height. For US airports the FAA's Digital Obstacle File
lists control towers with surveyed positions and heights; that is where the values for KLAF and KIND in the
example config come from. `heightM` is the height of the controllers' eyes above the ground, a little below
the top of the structure. Mark it `approximate: true` unless you surveyed it.

Look at the result in Photoreal. Where Google has the tower in 3D, the camera can end up inside it, with walls all
around: raise `heightM` a few metres above the structure, as for KMDW, KDTW and KDAY below.

### Airports that were tried

These were looked at in both base maps on 2026-11-25. The towers are from the FAA Digital Obstacle File of 2026-11-22;
Singapore's comes from OpenStreetMap.

```yaml
- icao: KORD # Chicago O'Hare. OAS 17-002277, 259 ft AGL
  radiusNm: 8
  ceilingFtAgl: 6000
  tower: { lat: 41.975961, lon: -87.903258, heightM: 72, approximate: true }
  defaultView: tower
- icao: KMDW # Chicago Midway. OAS 17-002320, 141 ft AGL; at 36 m the camera is inside the tower
  tower: { lat: 41.780219, lon: -87.752419, heightM: 46, approximate: true }
  defaultView: tower
- icao: KFWA # Fort Wayne. OAS 18-002642, 208 ft AGL (the file still has an older tower as well)
  tower: { lat: 40.972117, lon: -85.187733, heightM: 57, approximate: true }
  defaultView: tower
- icao: KDEN # Denver. OAS 08-000781, 337 ft AGL
  radiusNm: 10
  ceilingFtAgl: 6000
  tower: { lat: 39.862428, lon: -104.673633, heightM: 96, approximate: true }
  defaultView: tower
- icao: KDTW # Detroit. OAS 26-001770, 238 ft AGL; up to 70 m the camera is inside the tower
  radiusNm: 8
  ceilingFtAgl: 6000
  tower: { lat: 42.212722, lon: -83.35435, heightM: 76, approximate: true }
  defaultView: tower
- icao: KLAN # Lansing. OAS 26-025131, 83 ft AGL
  tower: { lat: 42.775142, lon: -84.589447, heightM: 23, approximate: true }
  defaultView: tower
- icao: KDAY # Dayton. OAS 39-020444, 256 ft AGL; up to 74 m the camera is inside the tower
  # The file also lists two older towers (39-025744 on the terminal, 39-025741). The blue-green
  # pavement in Photoreal is in Google's pictures, not drawn by TowerCab.
  tower: { lat: 39.900069, lon: -84.225486, heightM: 80, approximate: true }
  defaultView: tower
- icao: WSSS # Singapore Changi. Google has flat pictures there, without buildings
  radiusNm: 8
  ceilingFtAgl: 6000
  defaultView: tower
```

### The time zone

The clock, sunrise and sunset in the side panel are in the airport's time zone, found from its position with a small
table that can be wrong close to the border between two zones: of 32 US airports checked, many of them picked for being
near one, KTEL was an hour out. If yours is, put its `timezone` in, by its
[IANA name](https://en.wikipedia.org/wiki/List_of_tz_database_time_zones). The sky does not depend on it.

### Several airports

Only airports that someone is looking at are polled. adsb.fi allows one request a second, and the open airports
take turns: with two open each is updated about every 2.2 s, with three about every 3.3 s.

Every time an airport is opened in Photoreal counts as one "root tile" of the Cesium ion
[allowance](../README.md#a-cesium-ion-token), switching between airports included.

### Ground traffic

Public ADS-B services see little on the ground: their receivers are rarely close enough to an airport to hear
aircraft on the taxiways. If aircraft appear only once airborne, that is why, and the answer is
[your own receiver](RECEIVER.md) near the field. An aircraft that is heard on the taxiways only now and then stays where
it was last drawn for up to a minute instead of fading out.

## Every airport of a country

Instead of listing airports one by one, the catalog makes every airport of some kinds in some countries
available:

```yaml
catalog:
  countries: [US]
  types: [large_airport, medium_airport] # the default
  radiusNm: 25 # for the airports the catalog adds (default 25)
  ceilingFtAgl: 18000 # (default 18000)
```

The kinds are OurAirports' own. In its file of 2026-11-24 the United States had 95 large and 822 medium airports,
917 in all, and 15,214 small ones (`small_airport`), most of them private strips. Heliports, seaplane bases and
closed airports are never included. Each airport goes by its ICAO code, else its GPS code: Palm Beach, renamed in
2026, is `KDJT`, though OurAirports still files it as `KPBI`. The few whose code is not three or four letters or
digits are left out.

The airports listed under `airports` stay as they are, come first, and are what the home page shows. The others
are found with the search, there and in the top bar's switcher: by ICAO or IATA code, by a word of the name or the
city, and by state (`springfield il`). An airport that is listed is the same airport with the settings it is listed
with, so list one to give it a tower, radio stations or cameras.

What an airport from the catalog has: its runways and reference point from OurAirports, the METAR, the links, live
traffic as for any other, and the layout from OpenStreetMap, asked for the first time someone opens the airport
rather than at start (the public Overpass server is not to be asked for hundreds at once). Until it arrives,
Schematic shows the runways only, and the page picks the layout up on its own. A tower mapped in OpenStreetMap
gives it the Tower cab view, marked approximate; otherwise there is none, as without a `tower` here. It has no
radio stations and no cameras. The admin page offers only listed airports.

What it costs: nothing until someone opens one. The server keeps a few small records per airport, starts as quickly
(0.7 s with 918 airports on a desktop), and keeps the 64 most recently used layouts in memory, the rest on the disk.
`/api/airports` grows to about 200 KB for the 918, sent once per page. The search runs in the browser, which is
quick with a thousand airports; with `small_airport` the list would be some 16,000 long and several megabytes,
which this is not built for.

The limit that counts is how many airports are open at the same moment: adsb.fi takes one request a second from
this server for all of them together ([Several airports](#several-airports)).

## Removing an airport

Delete its entry. Browsers looking at it are told the airport is no longer available. The files cached for it
under `/data` can be left; they are small.
