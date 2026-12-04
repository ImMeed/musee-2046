import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetLoopback } from './test/loopback';

const tab = vi.hoisted(() => ({ id: 'tab-0', failTransport: false }));

vi.mock('trystero', async () => {
  const loopback = await import('./test/loopback');
  return {
    get selfId() {
      return tab.id;
    },
    joinRoom: (config: unknown, roomId: string) => {
      if (tab.failTransport) throw new Error('offline');
      return loopback.joinRoom(`${(config as { appId: string }).appId}`, roomId, tab.id);
    },
  };
});

type Identity = import('./identity').Identity;
type Send = (data: unknown) => Promise<unknown>;

const APP_ID = 'ndi2026-musee-2046-presence';

/** A fresh module instance is a separate tab. */
async function openTab(id: string, identity?: Identity, planetName?: string) {
  vi.resetModules();
  const presenceModule = await import('./presence');
  const identityModule = await import('./identity');
  const own = identity ?? (await identityModule.generateIdentity());
  tab.id = id;
  const presence = await presenceModule.openPresence({
    identity: own,
    ...(planetName === undefined ? {} : { planetName }),
  });
  return { presence, identity: own };
}

/** A raw loopback peer in the hall that sends announcements by hand. */
async function joinIntruder(id: string): Promise<Send> {
  const loopback = await import('./test/loopback');
  // The helper keys rooms by room id, so this raw peer shares the hall.
  const intruder = loopback.joinRoom({}, 'hall', id) as {
    makeAction(name: string): readonly [Send, unknown];
  };
  const [send] = intruder.makeAction('presence-v1');
  // Let the join handshake run before sending.
  await new Promise((resolve) => setTimeout(resolve, 50));
  return send;
}

const count = (handle: { getView(): { count: number } }) => handle.getView().count;
const settle = () => new Promise((resolve) => setTimeout(resolve, 100));

describe('presence', () => {
  beforeEach(() => {
    tab.failTransport = false;
    resetLoopback();
  });

  it('counts two browsers as two sessions and removes one when it leaves', async () => {
    const a = await openTab('tab-a');
    const b = await openTab('tab-b');
    await vi.waitFor(() => expect([count(a.presence), count(b.presence)]).toEqual([2, 2]));
    const remote = a.presence.getView().sessions.find((session) => !session.self);
    expect(remote).toMatchObject({ sessionId: 'tab-b', self: false });
    expect(remote).not.toHaveProperty('planetName');

    await b.presence.close();
    await vi.waitFor(() => expect(count(a.presence)).toBe(1));
    expect(a.presence.getView().sessions.map((session) => session.sessionId)).toEqual(['tab-a']);
    await a.presence.close();
  });

  it('counts two tabs of one browser as two sessions with one participant', async () => {
    const first = await openTab('tab-1');
    const second = await openTab('tab-2', first.identity);
    await vi.waitFor(() => expect(count(first.presence)).toBe(2));
    const hashes = first.presence.getView().sessions.map((session) => session.participantHash);
    expect(new Set(hashes).size).toBe(1);
    await first.presence.close();
    await second.presence.close();
  });

  it('propagates a signed planet name on remote join', async () => {
    const { buildPlanetSnapshot, checkPlanetDuplicates, toPlanetSessions } = await import('./planets');
    const a = await openTab('tab-a', undefined, 'Europa');
    const b = await openTab('tab-b', undefined, 'Titan');
    const c = await openTab('tab-c', undefined, 'Europa');
    await vi.waitFor(() => expect(count(a.presence)).toBe(3));
    const sessions = a.presence.getView().sessions;
    expect(sessions.find((session) => session.self)).toMatchObject({
      sessionId: 'tab-a',
      planetName: 'Europa',
    });
    expect(sessions.find((session) => session.sessionId === 'tab-b')).toMatchObject({
      planetName: 'Titan',
      self: false,
    });
    const check = checkPlanetDuplicates(buildPlanetSnapshot(toPlanetSessions(sessions)));
    expect(check.comparison).toMatchObject({ initialValue: 3, estimatedCorrectedValue: 2 });
    expect(check.faultyRecords).toHaveLength(1);

    await c.presence.close();
    await vi.waitFor(() => expect(count(a.presence)).toBe(2));
    expect(a.presence.getView().sessions.some((session) => session.sessionId === 'tab-c')).toBe(false);
    await a.presence.close();
    await b.presence.close();
  });

  it('refuses an invalid planet name before joining', async () => {
    vi.resetModules();
    const { openPresence } = await import('./presence');
    const identity = await (await import('./identity')).generateIdentity();
    await expect(openPresence({ identity, planetName: '<b>Mars</b>' })).rejects.toThrow(TypeError);
    await expect(openPresence({ identity, planetName: ' Mars' })).rejects.toThrow(TypeError);
  });

  it('drops an announcement whose planet name was changed after signing', async () => {
    const a = await openTab('tab-a', undefined, 'Europa');
    const send = await joinIntruder('tab-evil');
    const { canonicalPresenceBytes } = await import('./canonical');
    const { generateIdentity, signBytes } = await import('./identity');
    const identity = await generateIdentity();
    const fields = {
      appId: APP_ID,
      sessionId: 'tab-evil',
      publicKey: identity.publicKey,
      joinedAt: Date.now(),
      planetName: 'Titan',
    };
    const signature = await signBytes(identity, canonicalPresenceBytes(fields));
    const { publicKey, joinedAt } = fields;
    // Same signature, another name: verification fails.
    await send({ publicKey, joinedAt, planetName: 'Sedna', signature });
    // Same signature without the name: the legacy encoding does not match either.
    await send({ publicKey, joinedAt, signature });
    // Not a valid planet name: refused by the schema.
    await send({ publicKey, joinedAt, planetName: '<i>', signature });
    await settle();
    expect(count(a.presence)).toBe(1);

    // Control: the untouched announcement is accepted with its name.
    await send({ publicKey, joinedAt, planetName: 'Titan', signature });
    await vi.waitFor(() => expect(count(a.presence)).toBe(2));
    expect(
      a.presence.getView().sessions.find((session) => session.sessionId === 'tab-evil'),
    ).toMatchObject({ planetName: 'Titan', self: false });
    await a.presence.close();
  });

  it('ignores forged, replayed, and malformed announcements', async () => {
    const a = await openTab('tab-a');
    const b = await openTab('tab-b');
    await vi.waitFor(() => expect(count(a.presence)).toBe(2));

    const send = await joinIntruder('tab-evil');
    await send({ publicKey: a.identity.publicKey, joinedAt: Date.now(), signature: 'A'.repeat(86) });
    await send({ nonsense: true });

    const { canonicalPresenceBytes } = await import('./canonical');
    const { generateIdentity, signBytes } = await import('./identity');
    const announce = async (identity: Identity, sessionId: string) => {
      const fields = {
        appId: APP_ID,
        sessionId,
        publicKey: identity.publicKey,
        joinedAt: Date.now(),
      };
      await send({
        publicKey: fields.publicKey,
        joinedAt: fields.joinedAt,
        signature: await signBytes(identity, canonicalPresenceBytes(fields)),
      });
    };
    // A genuine signature made for another tab, replayed by the intruder.
    await announce(a.identity, 'tab-a');
    await settle();
    expect(count(a.presence)).toBe(2);

    // Control: the same channel accepts a correctly signed legacy announcement.
    await announce(await generateIdentity(), 'tab-evil');
    await vi.waitFor(() => expect(count(a.presence)).toBe(3));
    await a.presence.close();
    await b.presence.close();
  });

  it('keeps the session while another handle is open', async () => {
    vi.resetModules();
    const { openPresence } = await import('./presence');
    const identity = await (await import('./identity')).generateIdentity();
    tab.id = 'tab-shared';
    const first = await openPresence({ identity });
    const second = await openPresence({ identity });
    await first.close();
    expect(second.getView().state).not.toBe('closed');
    expect(count(second)).toBe(1);
    await second.close();
  });

  it('discovers same-origin tabs via BroadcastChannel even when WebRTC fails, and removes them on pagehide/close', async () => {
    tab.failTransport = true;
    const a = await openTab('bc-a', undefined, 'Europa');
    const b = await openTab('bc-b', undefined, 'Titan');
    await vi.waitFor(() => expect([count(a.presence), count(b.presence)]).toEqual([2, 2]));
    expect(a.presence.getView().sessions.find((s) => s.sessionId === 'bc-b')).toMatchObject({
      planetName: 'Titan',
      self: false,
    });

    window.dispatchEvent(new Event('pagehide'));
    await vi.waitFor(() => expect([count(a.presence), count(b.presence)]).toEqual([1, 1]));
    expect(a.presence.getView().sessions.map((s) => s.sessionId)).toEqual(['bc-a']);
    await a.presence.close();
    await b.presence.close();
  });

  it('rejects forged or tampered BroadcastChannel payloads', async () => {
    tab.failTransport = true;
    const a = await openTab('bc-safe', undefined, 'Europa');
    const channel = new BroadcastChannel(`${APP_ID}:hall`);
    try {
      const { canonicalPresenceBytes } = await import('./canonical');
      const { generateIdentity, signBytes } = await import('./identity');
      const identity = await generateIdentity();
      const fields = {
        appId: APP_ID,
        sessionId: 'bc-evil',
        publicKey: identity.publicKey,
        joinedAt: Date.now(),
        planetName: 'Titan',
      };
      const signature = await signBytes(identity, canonicalPresenceBytes(fields));

      channel.postMessage({ kind: 'hello', sessionId: 42 });
      channel.postMessage({ kind: 'leave', sessionId: 'bc-safe' });
      channel.postMessage({
        kind: 'hello',
        sessionId: 'bc-evil',
        payload: { publicKey: fields.publicKey, joinedAt: fields.joinedAt, planetName: 'Mars', signature },
      });
      await settle();
      expect(count(a.presence)).toBe(1);

      channel.postMessage({
        kind: 'hello',
        sessionId: 'bc-evil',
        payload: { publicKey: fields.publicKey, joinedAt: fields.joinedAt, planetName: 'Titan', signature },
      });
      await vi.waitFor(() => expect(count(a.presence)).toBe(2));

      channel.postMessage({ kind: 'leave', sessionId: 'bc-evil' });
      await vi.waitFor(() => expect(count(a.presence)).toBe(1));
    } finally {
      channel.close();
      await a.presence.close();
    }
  });
});
