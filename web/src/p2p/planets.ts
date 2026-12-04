import type { PresenceSession } from './presence';
import { isValidPlanetName } from './validation';

/**
 * Visitor planets of the solar-system hall, and the "one name = one planet"
 * check run entirely in the browser. Nothing here sends anything anywhere,
 * and the sessions given in are never changed.
 */

export interface PlanetAppearance {
  readonly name: string;
  readonly color: string;
  /** Secondary band colour, drawn over `color`. */
  readonly bands?: string;
  readonly ring?: boolean;
  /** Radius in scene units. */
  readonly size: number;
  /** Orbital speed in radians per frame step. */
  readonly speed: number;
}

/** Visitor worlds. Kept apart from the eight core planets of the hall (mercure … neptune). */
export const PLANET_CATALOG: readonly PlanetAppearance[] = Object.freeze(
  [
    { name: 'Europa', color: '#d9c7a7', bands: '#a8744f', size: 0.7, speed: 0.042 },
    { name: 'Titan', color: '#d99a3e', bands: '#b8792a', size: 1.05, speed: 0.024 },
    { name: 'Enceladus', color: '#eef4f7', size: 0.55, speed: 0.05 },
    { name: 'Ganymède', color: '#9d9182', bands: '#6f6458', size: 1.15, speed: 0.032 },
    { name: 'Callisto', color: '#5f5548', size: 1.0, speed: 0.027 },
    { name: 'Io', color: '#e8d25a', bands: '#c47a2c', size: 0.75, speed: 0.055 },
    { name: 'Triton', color: '#c9b2a6', size: 0.8, speed: 0.021 },
    { name: 'Charon', color: '#8b8782', size: 0.6, speed: 0.018 },
    { name: 'Cérès', color: '#7d7a74', size: 0.58, speed: 0.046 },
    { name: 'Éris', color: '#e3e1dc', size: 0.68, speed: 0.016 },
    { name: 'Sedna', color: '#b5452f', size: 0.62, speed: 0.015 },
    { name: 'Phobos', color: '#6d5d50', size: 0.55, speed: 0.053 },
    { name: 'Kepler-442b', color: '#4e8f6a', bands: '#2f6d8f', size: 1.3, speed: 0.03 },
    { name: 'Proxima b', color: '#9b4d3b', bands: '#c27a52', size: 1.1, speed: 0.038 },
    { name: 'TRAPPIST-1e', color: '#3f6fb0', bands: '#7fa7d6', size: 0.95, speed: 0.035 },
    { name: 'Gliese 667Cc', color: '#c58f5b', ring: true, size: 1.35, speed: 0.02 },
  ].map((planet) => Object.freeze(planet)),
);

const SESSION_KEY = 'musee-2046-planet-name';

function catalogEntry(planetName: string): PlanetAppearance | undefined {
  const wanted = planetName.toLocaleLowerCase('fr');
  return PLANET_CATALOG.find((planet) => planet.name.toLocaleLowerCase('fr') === wanted);
}

/** FNV-1a 32-bit over the UTF-8 bytes. */
function hash32(text: string): number {
  let hash = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(text)) {
    hash ^= byte;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

function hslToHex(hue: number, saturation: number, lightness: number): string {
  const s = saturation / 100;
  const l = lightness / 100;
  const k = (n: number): number => (n + hue / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const channel = (n: number): string =>
    Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))))
      .toString(16)
      .padStart(2, '0');
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}

/**
 * How a planet looks in the 3D hall: its catalog entry (case-insensitive), or
 * an appearance derived deterministically from the name, so every visitor
 * sees a custom `?planet=` world the same way.
 */
export function getPlanetAppearance(planetName: string): PlanetAppearance {
  const known = catalogEntry(planetName);
  if (known) return known;
  const hash = hash32(planetName.normalize('NFC').toLocaleLowerCase('fr'));
  const hue = hash % 360;
  const saturation = 35 + ((hash >>> 9) % 36);
  const lightness = 45 + ((hash >>> 15) % 21);
  return {
    name: planetName,
    color: hslToHex(hue, saturation, lightness),
    ...(((hash >>> 26) & 1) === 1 ? { bands: hslToHex((hue + 24) % 360, saturation, lightness - 18) } : {}),
    ...(((hash >>> 27) & 3) === 0 ? { ring: true } : {}),
    size: 0.55 + ((hash >>> 4) % 81) / 100,
    speed: 0.015 + ((hash >>> 20) % 41) / 1000,
  };
}

/** A catalog name, drawn with WebCrypto when available. */
export function pickRandomPlanetName(): string {
  const size = PLANET_CATALOG.length;
  const index =
    typeof globalThis.crypto?.getRandomValues === 'function'
      ? (globalThis.crypto.getRandomValues(new Uint32Array(1))[0] ?? 0) % size
      : Math.floor(Math.random() * size) % size;
  return PLANET_CATALOG[index]!.name;
}

/** Catalog spelling for a catalog name, so "europa" and "Europa" are one planet. */
function canonicalPlanetName(planetName: string): string {
  return catalogEntry(planetName)?.name ?? planetName;
}

function defaultSessionStore(): Pick<Storage, 'getItem' | 'setItem'> | undefined {
  try {
    return typeof sessionStorage === 'undefined' ? undefined : sessionStorage;
  } catch {
    return undefined;
  }
}

/**
 * The planet this tab shows: a valid `?planet=` query parameter first, then
 * the name kept for this tab, else a random catalog planet. The result is
 * kept per tab (sessionStorage), so a reload keeps the same planet.
 */
export function resolveVisitorPlanetName(
  search: string = typeof window === 'undefined' ? '' : window.location.search,
  store: Pick<Storage, 'getItem' | 'setItem'> | undefined = defaultSessionStore(),
): string {
  const read = (): string | null => {
    try {
      return store?.getItem(SESSION_KEY) ?? null;
    } catch {
      return null;
    }
  };
  const requested = new URLSearchParams(search).get('planet');
  const stored = read();
  const chosen = isValidPlanetName(requested)
    ? canonicalPlanetName(requested)
    : isValidPlanetName(stored)
      ? canonicalPlanetName(stored)
      : pickRandomPlanetName();
  if (chosen !== stored) {
    try {
      store?.setItem(SESSION_KEY, chosen);
    } catch {
      // Private mode or full storage: the planet lasts until the page closes.
    }
  }
  return chosen;
}

/* ------------------------------ Snapshot ------------------------------ */

export interface PlanetSession {
  /** Transport id of one tab. It never leaves the device. */
  readonly sessionId: string;
  readonly planetName: string;
  readonly joinedAt: number;
  readonly self: boolean;
  /** A local demo copy (see withReplayedPlanetDuplicate), never broadcast. */
  readonly simulated?: boolean;
}

export interface PlanetRecord {
  /** Per-snapshot label (`planete-a`, ...), never the transport id. */
  readonly recordId: string;
  readonly planetName: string;
  readonly value: 1;
  readonly gallery: 'solar-system';
}

export interface PlanetDuplicate {
  readonly recordId: string;
  readonly issue: 'duplicate';
  readonly duplicateOf: string;
  readonly planetName: string;
  readonly excludedValue: 1;
  /** Service explanation, to be rendered as text only. Absent for a local check. */
  readonly reason?: string;
}

export interface PlanetCheck {
  readonly sourceDataPreserved: true;
  readonly faultyRecords: readonly PlanetDuplicate[];
  readonly comparison: {
    readonly initialValue: number;
    readonly estimatedCorrectedValue: number;
    readonly delta: number;
    /**
     * Percentage of the initial value, rounded to two decimals like the Data
     * Detective engine. `null` when the initial value is 0 (empty hall).
     */
    readonly deltaPercent: number | null;
    readonly percentBase: 'initial';
    readonly unit: 'planètes';
  };
}

/** Same rounding as the engine's `round2(((c - i) / i) * 100)`, without a negative zero. */
export function planetDeltaPercent(initialValue: number, delta: number): number | null {
  if (initialValue === 0) return null;
  const raw = Math.round((delta / initialValue) * 100 * 100) / 100;
  return Object.is(raw, -0) ? 0 : raw;
}

/** 0 -> a, 25 -> z, 26 -> aa. */
function letters(index: number): string {
  const prefix = index >= 26 ? letters(Math.floor(index / 26) - 1) : '';
  return prefix + String.fromCharCode(97 + (index % 26));
}

/** Presence sessions that announced a planet, ready for buildPlanetSnapshot. */
export function toPlanetSessions(sessions: readonly PresenceSession[]): readonly PlanetSession[] {
  return sessions.flatMap(({ sessionId, planetName, joinedAt, self }) =>
    planetName === undefined ? [] : [{ sessionId, planetName, joinedAt, self }],
  );
}

/**
 * Freeze the sessions into records that carry no transport id or key. Order
 * is deterministic: arrival time, then session id in code-point order.
 */
export function buildPlanetSnapshot(sessions: readonly PlanetSession[]): readonly PlanetRecord[] {
  const ordered = [...sessions].sort(
    (first, second) =>
      first.joinedAt - second.joinedAt ||
      (first.sessionId < second.sessionId ? -1 : first.sessionId > second.sessionId ? 1 : 0),
  );
  return Object.freeze(
    ordered.map((session, index) =>
      Object.freeze({
        recordId: `planete-${letters(index)}`,
        planetName: session.planetName,
        value: 1 as const,
        gallery: 'solar-system' as const,
      }),
    ),
  );
}

/** Keep the first record of each planet name and report the repeats as duplicates. */
export function checkPlanetDuplicates(records: readonly PlanetRecord[]): PlanetCheck {
  const first = new Map<string, string>();
  const faultyRecords: PlanetDuplicate[] = [];
  for (const record of records) {
    const original = first.get(record.planetName);
    if (original === undefined) first.set(record.planetName, record.recordId);
    else {
      faultyRecords.push({
        recordId: record.recordId,
        issue: 'duplicate',
        duplicateOf: original,
        planetName: record.planetName,
        excludedValue: 1,
      });
    }
  }
  const initialValue = records.length;
  const delta = first.size - initialValue;
  return {
    sourceDataPreserved: true,
    faultyRecords,
    comparison: {
      initialValue,
      estimatedCorrectedValue: first.size,
      delta,
      deltaPercent: planetDeltaPercent(initialValue, delta),
      percentBase: 'initial',
      unit: 'planètes',
    },
  };
}

/** Demo helper: a local copy with this tab's planet announced twice. It is never broadcast. */
export function withReplayedPlanetDuplicate(
  sessions: readonly PlanetSession[],
): readonly PlanetSession[] {
  const source = sessions.find((session) => session.self) ?? sessions[0];
  if (!source) return [...sessions];
  return [
    ...sessions,
    {
      sessionId: `rejeu-${source.sessionId}`,
      planetName: source.planetName,
      joinedAt: source.joinedAt + 1,
      self: false,
      simulated: true,
    },
  ];
}

/**
 * Local fingerprint of a snapshot, for tracing a decision. It depends only on
 * the records. It is not the Data Detective service's proofHash.
 */
export async function planetSnapshotHash(records: readonly PlanetRecord[]): Promise<string> {
  const canonical = JSON.stringify([
    'musee-2046-planets-v1',
    ...records.map((record) => [record.recordId, record.planetName]),
  ]);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}
