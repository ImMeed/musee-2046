import { describe, expect, it, vi } from 'vitest';
import {
  buildPlanetSnapshot,
  checkPlanetDuplicates,
  getPlanetAppearance,
  pickRandomPlanetName,
  PLANET_CATALOG,
  planetDeltaPercent,
  planetSnapshotHash,
  resolveVisitorPlanetName,
  withReplayedPlanetDuplicate,
  type PlanetSession,
} from './planets';
import { isValidPlanetName } from './validation';

const CORE_PLANETS = ['mercure', 'venus', 'vénus', 'terre', 'mars', 'jupiter', 'saturne', 'uranus', 'neptune'];

const memoryStore = (initial: Record<string, string> = {}) => {
  const items = new Map(Object.entries(initial));
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
  };
};

const session = (sessionId: string, planetName: string, joinedAt: number, self = false): PlanetSession => ({
  sessionId,
  planetName,
  joinedAt,
  self,
});

describe('PLANET_CATALOG', () => {
  it('lists 16 distinct, valid visitor worlds apart from the core planets', () => {
    expect(PLANET_CATALOG).toHaveLength(16);
    const names = PLANET_CATALOG.map((planet) => planet.name);
    expect(new Set(names.map((name) => name.toLowerCase())).size).toBe(16);
    for (const planet of PLANET_CATALOG) {
      expect(isValidPlanetName(planet.name)).toBe(true);
      expect(CORE_PLANETS).not.toContain(planet.name.toLowerCase());
      expect(planet.color).toMatch(/^#[0-9a-f]{6}$/);
      expect(planet.size).toBeGreaterThanOrEqual(0.55);
      expect(planet.size).toBeLessThanOrEqual(1.35);
      expect(planet.speed).toBeGreaterThanOrEqual(0.015);
      expect(planet.speed).toBeLessThanOrEqual(0.055);
    }
    expect(Object.isFrozen(PLANET_CATALOG)).toBe(true);
  });
});

describe('getPlanetAppearance', () => {
  it('returns the catalog entry, ignoring case', () => {
    expect(getPlanetAppearance('titan')).toBe(PLANET_CATALOG.find((planet) => planet.name === 'Titan'));
    expect(getPlanetAppearance('GANYMÈDE').name).toBe('Ganymède');
  });

  it('derives a stable, in-range appearance for a custom name', () => {
    const first = getPlanetAppearance('Ada Lovelace');
    expect(getPlanetAppearance('Ada Lovelace')).toEqual(first);
    expect(first.name).toBe('Ada Lovelace');
    expect(first.color).toMatch(/^#[0-9a-f]{6}$/);
    for (const name of ['Ada Lovelace', 'Nova', 'Zorg 9', "Terre d'Ada", 'Planète 42']) {
      const look = getPlanetAppearance(name);
      expect(look.size).toBeGreaterThanOrEqual(0.55);
      expect(look.size).toBeLessThanOrEqual(1.35);
      expect(look.speed).toBeGreaterThanOrEqual(0.015);
      expect(look.speed).toBeLessThanOrEqual(0.055);
      if (look.bands !== undefined) expect(look.bands).toMatch(/^#[0-9a-f]{6}$/);
    }
    expect(getPlanetAppearance('Nova').color).not.toBe(getPlanetAppearance('Zorg 9').color);
  });
});

describe('pickRandomPlanetName / resolveVisitorPlanetName', () => {
  it('draws from the catalog with WebCrypto, or Math.random without it', () => {
    const names = PLANET_CATALOG.map((planet) => planet.name);
    expect(names).toContain(pickRandomPlanetName());
    vi.stubGlobal('crypto', undefined);
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.99);
    expect(pickRandomPlanetName()).toBe(names[15]);
    random.mockRestore();
  });

  it('prefers a valid ?planet= parameter and keeps it for the tab', () => {
    const store = memoryStore({ 'musee-2046-planet-name': 'Titan' });
    expect(resolveVisitorPlanetName('?planet=Ada%20Lovelace', store)).toBe('Ada Lovelace');
    expect(store.items.get('musee-2046-planet-name')).toBe('Ada Lovelace');
    expect(resolveVisitorPlanetName('?planet=europa', store)).toBe('Europa');
  });

  it('ignores an invalid ?planet= parameter', () => {
    const store = memoryStore({ 'musee-2046-planet-name': 'Titan' });
    expect(resolveVisitorPlanetName('?planet=%3Cscript%3E', store)).toBe('Titan');
    expect(resolveVisitorPlanetName('?planet=%20Titan', store)).toBe('Titan');
  });

  it('picks a catalog planet on the first visit and keeps it across reloads', () => {
    const store = memoryStore();
    const first = resolveVisitorPlanetName('', store);
    expect(PLANET_CATALOG.map((planet) => planet.name)).toContain(first);
    expect(store.items.get('musee-2046-planet-name')).toBe(first);
    expect(resolveVisitorPlanetName('', store)).toBe(first);
  });

  it('replaces a corrupted stored name and survives a failing store', () => {
    const store = memoryStore({ 'musee-2046-planet-name': '<b>x</b>' });
    const name = resolveVisitorPlanetName('', store);
    expect(isValidPlanetName(name)).toBe(true);
    const broken = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    expect(resolveVisitorPlanetName('?planet=Io', broken)).toBe('Io');
  });

  it('reads window.location and sessionStorage by default', () => {
    sessionStorage.clear();
    window.history.replaceState(null, '', '/?planet=Callisto');
    expect(resolveVisitorPlanetName()).toBe('Callisto');
    expect(sessionStorage.getItem('musee-2046-planet-name')).toBe('Callisto');
    window.history.replaceState(null, '', '/');
    expect(resolveVisitorPlanetName()).toBe('Callisto');
    sessionStorage.clear();
  });
});

describe('buildPlanetSnapshot', () => {
  it('orders by arrival then session id and keeps only the four whitelisted fields', () => {
    const sessions = [
      { ...session('tab-z', 'Titan', 20), participantHash: 'f'.repeat(64) },
      session('tab-b', 'Europa', 10, true),
      session('tab-a', 'Io', 10),
    ];
    const records = buildPlanetSnapshot(sessions);
    expect(records).toEqual([
      { recordId: 'planete-a', planetName: 'Io', value: 1, gallery: 'solar-system' },
      { recordId: 'planete-b', planetName: 'Europa', value: 1, gallery: 'solar-system' },
      { recordId: 'planete-c', planetName: 'Titan', value: 1, gallery: 'solar-system' },
    ]);
    expect(JSON.stringify(records)).not.toMatch(/tab-|f{64}|self/);
    expect(Object.isFrozen(records)).toBe(true);
    expect(Object.isFrozen(records[0])).toBe(true);
    // The same sessions in another order give the same snapshot.
    expect(buildPlanetSnapshot([...sessions].reverse())).toEqual(records);
  });

  it('uses code-point order for session ids and spreads labels past z', () => {
    const records = buildPlanetSnapshot([session('b', 'Io', 1), session('B', 'Titan', 1)]);
    expect(records.map((record) => record.planetName)).toEqual(['Titan', 'Io']);
    const many = buildPlanetSnapshot(
      Array.from({ length: 28 }, (_unused, index) => session(`s-${String(index).padStart(2, '0')}`, 'Io', index)),
    );
    expect(many.slice(25).map((record) => record.recordId)).toEqual(['planete-z', 'planete-aa', 'planete-ab']);
  });
});

describe('checkPlanetDuplicates', () => {
  it('keeps the first of each planet name and flags every repeat', () => {
    const records = buildPlanetSnapshot([
      session('a', 'Europa', 1),
      session('b', 'Titan', 2),
      session('c', 'Europa', 3),
      session('d', 'Europa', 4),
    ]);
    const check = checkPlanetDuplicates(records);
    expect(check.sourceDataPreserved).toBe(true);
    expect(check.faultyRecords).toEqual([
      { recordId: 'planete-c', issue: 'duplicate', duplicateOf: 'planete-a', planetName: 'Europa', excludedValue: 1 },
      { recordId: 'planete-d', issue: 'duplicate', duplicateOf: 'planete-a', planetName: 'Europa', excludedValue: 1 },
    ]);
    expect(check.comparison).toEqual({
      initialValue: 4,
      estimatedCorrectedValue: 2,
      delta: -2,
      deltaPercent: -50,
      percentBase: 'initial',
      unit: 'planètes',
    });
  });

  it('leaves the records untouched and handles an empty sky', () => {
    const records = buildPlanetSnapshot([session('a', 'Io', 1), session('b', 'Io', 2)]);
    const before = JSON.stringify(records);
    checkPlanetDuplicates(records);
    expect(JSON.stringify(records)).toBe(before);
    expect(checkPlanetDuplicates([]).comparison).toMatchObject({ initialValue: 0, deltaPercent: null });
  });
});

describe('planetDeltaPercent', () => {
  it('matches the Data Detective engine rounding', () => {
    expect(planetDeltaPercent(160, 67 - 160)).toBe(-58.13);
    expect(planetDeltaPercent(3, -1)).toBe(-33.33);
    expect(planetDeltaPercent(210, 70)).toBe(33.33);
    expect(planetDeltaPercent(0, 0)).toBeNull();
    expect(Object.is(planetDeltaPercent(5, 0), 0)).toBe(true);
    expect(Object.is(planetDeltaPercent(1e9, -1), 0)).toBe(true);
  });
});

describe('withReplayedPlanetDuplicate', () => {
  it('adds a simulated local copy of this tab planet without changing the input', () => {
    const sessions = [session('tab-a', 'Io', 5), session('tab-b', 'Titan', 9, true)];
    const replayed = withReplayedPlanetDuplicate(sessions);
    expect(sessions).toHaveLength(2);
    expect(replayed.at(-1)).toEqual({
      sessionId: 'rejeu-tab-b',
      planetName: 'Titan',
      joinedAt: 10,
      self: false,
      simulated: true,
    });
    expect(checkPlanetDuplicates(buildPlanetSnapshot(replayed)).faultyRecords).toHaveLength(1);
  });

  it('falls back to the first session and accepts an empty list', () => {
    expect(withReplayedPlanetDuplicate([session('tab-a', 'Io', 5)]).at(-1)).toMatchObject({
      sessionId: 'rejeu-tab-a',
      planetName: 'Io',
    });
    expect(withReplayedPlanetDuplicate([])).toEqual([]);
  });
});

describe('planetSnapshotHash', () => {
  it('is a stable SHA-256 of the record ids and planet names', async () => {
    const records = buildPlanetSnapshot([session('a', 'Io', 1), session('b', 'Titan', 2)]);
    const hash = await planetSnapshotHash(records);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(await planetSnapshotHash(buildPlanetSnapshot([session('x', 'Io', 1), session('y', 'Titan', 2)]))).toBe(hash);
    expect(await planetSnapshotHash(buildPlanetSnapshot([session('a', 'Io', 1), session('b', 'Io', 2)]))).not.toBe(hash);
  });
});
