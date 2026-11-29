import type { AirportSummary } from '@towercab/shared';
import { type KeyboardEvent, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { placeOf, searchAirports } from '../airportSearch';

interface Props {
  icao: string;
  airports: AirportSummary[];
  onAirport(icao: string): void;
}

const SHOWN = 12;

/**
 * The airport switcher: shows the current airport, and on focus becomes a search over every airport the
 * server has. With nothing typed it offers the airports listed in the config file.
 *
 * The list is drawn in a portal at a fixed position: on a small screen the top bar scrolls sideways, which
 * would clip anything that hangs out of it.
 */
export function AirportPicker({ icao, airports, onAirport }: Props) {
  const current = airports.find((a) => a.icao === icao);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [anchor, setAnchor] = useState<{ left: number; top: number; width: number } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();

  const options = useMemo(
    () =>
      query.trim()
        ? searchAirports(airports, query, SHOWN)
        : airports.filter((a) => a.featured).slice(0, SHOWN),
    [airports, query],
  );

  const show = () => {
    const box = input.current?.getBoundingClientRect();
    if (box) {
      // At least wide enough for a name, and never past the edge of the window.
      const width = Math.min(Math.max(box.width, 300), window.innerWidth - 16);
      const left = Math.max(8, Math.min(box.left, window.innerWidth - width - 8));
      setAnchor({ left, top: box.bottom + 4, width });
    }
    setOpen(true);
    setActive(0);
  };
  const hide = () => {
    setOpen(false);
    setQuery('');
  };
  const choose = (airport: AirportSummary | undefined) => {
    if (!airport?.available) return;
    hide();
    input.current?.blur();
    if (airport.icao !== icao) onAirport(airport.icao);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) show();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive((i) => Math.min(Math.max(i + step, 0), Math.max(options.length - 1, 0)));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      choose(options[active]);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      hide();
      input.current?.blur();
    }
  };

  const optionId = (i: number) => `${listId}-${i}`;
  const label = current ? `${current.icao} · ${current.name}` : icao;

  return (
    <div className="airport-picker">
      <label className="visually-hidden" htmlFor={`${listId}-input`}>
        Airport
      </label>
      <input
        id={`${listId}-input`}
        ref={input}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && options[active] ? optionId(active) : undefined}
        value={open ? query : label}
        placeholder="Code, name or city"
        title={open ? undefined : `${label}. Type to find another airport.`}
        autoComplete="off"
        spellCheck={false}
        onFocus={show}
        onBlur={hide}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
        }}
        onKeyDown={onKeyDown}
        data-testid="airport-switcher"
      />
      {open &&
        anchor &&
        createPortal(
          <div
            className="airport-options"
            style={{ left: anchor.left, top: anchor.top, width: anchor.width }}
          >
            <div
              id={listId}
              role="listbox"
              aria-label="Airports"
              data-testid="airport-options"
              // Keep the focus in the search box, so that a click on an option is not lost to the blur.
              onMouseDown={(e) => e.preventDefault()}
            >
              {options.map((a, i) => (
                // The search box takes the keys for the list (arrows, Enter, Escape), as a combobox does.
                <div
                  key={a.icao}
                  id={optionId(i)}
                  role="option"
                  tabIndex={-1}
                  aria-selected={i === active}
                  aria-disabled={!a.available || undefined}
                  className={i === active ? 'active' : undefined}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => choose(a)}
                  onKeyDown={onKeyDown}
                >
                  <strong>{a.icao}</strong>
                  <span>{a.name}</span>
                  <span className="muted">{placeOf(a)}</span>
                </div>
              ))}
            </div>
            {options.length === 0 && (
              <p className="muted">
                {query.trim() ? `No airport matches "${query.trim()}".` : 'Type a code, a name or a city.'}
              </p>
            )}
          </div>,
          document.body,
        )}
    </div>
  );
}
