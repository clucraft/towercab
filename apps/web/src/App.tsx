import type { AirportSummary } from '@towercab/shared';
import { lazy, Suspense, useEffect, useState } from 'react';
import { placeOf, searchAirports } from './airportSearch';
import { api } from './api';
import { AirportPage } from './pages/AirportPage';
import { DebugPage } from './pages/DebugPage';
import { navigate, useRoute } from './router';

// Few people ever open the admin page; it is fetched when they do.
const AdminPage = lazy(() => import('./pages/AdminPage').then((m) => ({ default: m.AdminPage })));

/** With more airports than this, the landing page offers a search. */
const SEARCH_FROM = 8;
const RESULTS = 20;

/** The line under the search box. */
function searchHint(query: string, found: number, others: number, featured: number): string | null {
  const typed = query.trim();
  if (typed) {
    if (found === 0) return `No airport matches "${typed}".`;
    return found === RESULTS ? `The first ${RESULTS} matches. Type more to narrow it down.` : null;
  }
  if (others === 0) return null;
  const count = others.toLocaleString('en-US');
  return `${count} ${featured > 0 ? 'more airports' : 'airports'}: search by code, name or city.`;
}

/** Landing page: the airports listed in the config file, and a search over all of them. */
function Home() {
  const [airports, setAirports] = useState<AirportSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    api
      .airports(controller.signal)
      .then(setAirports)
      .catch((err: Error) => {
        if (err.name !== 'AbortError') setError(err.message);
      });
    return () => controller.abort();
  }, []);

  const all = airports ?? [];
  const featured = all.filter((a) => a.featured);
  const searching = query.trim() !== '';
  const shown = searching ? searchAirports(all, query, RESULTS) : featured;
  const others = all.length - featured.length;

  return (
    <main className="placeholder home">
      <h1>TowerCab</h1>
      <p>Live aircraft around an airport in 3D.</p>
      {error && <p role="alert">Could not reach the server: {error}</p>}
      {all.length > SEARCH_FROM && (
        <form
          className="airport-search"
          onSubmit={(e) => {
            e.preventDefault();
            const first = shown.find((a) => a.available);
            if (first) navigate(`/${first.icao}`);
          }}
        >
          <label className="visually-hidden" htmlFor="airport-search">
            Search airports
          </label>
          <input
            id="airport-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Find an airport: KORD, ORD, O'Hare or Chicago"
            autoComplete="off"
            spellCheck={false}
            data-testid="airport-search"
          />
          <p className="muted" aria-live="polite">
            {searchHint(query, shown.length, others, featured.length)}
          </p>
        </form>
      )}
      <nav className="airport-list" data-testid="airport-list">
        {shown.map((a) => (
          <div key={a.icao} className="airport-card">
            <strong>{a.icao}</strong>
            <span className="airport-name">
              {a.name}
              {placeOf(a) && <span className="muted"> · {placeOf(a)}</span>}
            </span>
            {a.available ? (
              <span className="airport-links">
                <button type="button" className="link" onClick={() => navigate(`/${a.icao}`)}>
                  3D view
                </button>
                <button type="button" className="link" onClick={() => navigate(`/debug/${a.icao}`)}>
                  Live table
                </button>
              </span>
            ) : (
              <span className="muted">no reference data yet</span>
            )}
          </div>
        ))}
      </nav>
      <footer>Not for navigation or operational use.</footer>
    </main>
  );
}

export function App() {
  const route = useRoute();
  switch (route.name) {
    case 'home':
      return <Home />;
    case 'debug':
      return <DebugPage icao={route.icao} />;
    case 'airport':
      return <AirportPage icao={route.icao} />;
    case 'admin':
      return (
        <Suspense
          fallback={
            <main className="placeholder">
              <p className="muted">Loading…</p>
            </main>
          }
        >
          <AdminPage />
        </Suspense>
      );
    default:
      return (
        <main className="placeholder">
          <h1>TowerCab</h1>
          <p>There is nothing at this address.</p>
          <button type="button" className="link" onClick={() => navigate('/')}>
            Back to the airport list
          </button>
        </main>
      );
  }
}
