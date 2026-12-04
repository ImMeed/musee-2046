import { canonicalPresenceBytes } from './canonical';
import { signBytes, verifyBytes, type Identity } from './identity';
import { admitEvent, type WindowEntry, type WindowLimits } from './rate';
import { APP_ID, DEFAULT_RELAY_URLS, validateRelayUrls, type RoomOptions } from './room';
import { isValidPlanetName, parsePresenceAnnouncement } from './validation';

/**
 * Ephemeral peer-to-peer presence. Nothing here is persisted, written to Yjs,
 * or sent to any server: sessions exist only while their tab is connected.
 */

const PRESENCE_ROOM = 'hall';
/** Trystero limits action names to 12 bytes. */
const PRESENCE_ACTION = 'presence-v1';
const ANNOUNCE_LIMITS: WindowLimits = {
  windowMs: 10_000,
  maxEvents: 5,
  maxBytes: Number.POSITIVE_INFINITY,
};
const ANNOUNCE_ATTEMPTS = 3;
const ANNOUNCE_RETRY_MS = 5_000;
const MAX_SESSIONS = 500;

export interface PresenceSession {
  /** Transport id of one tab. It changes on every page load. */
  readonly sessionId: string;
  /** SHA-256 of the browser's public key: one value per browser profile. */
  readonly participantHash: string;
  /** Self-declared by the peer. */
  readonly joinedAt: number;
  /** Signed by the peer with its announcement; absent for older clients. */
  readonly planetName?: string;
  readonly self: boolean;
}

export type PresenceState = 'searching' | 'connected' | 'offline' | 'closed';

export interface PresenceView {
  /** Every known session, this tab included, oldest first. */
  readonly sessions: readonly PresenceSession[];
  /** Raw session count, duplicates included. See checkSouls. */
  readonly count: number;
  readonly state: PresenceState;
}

export interface Presence {
  getView(): PresenceView;
  subscribe(listener: (view: PresenceView) => void): () => void;
  close(): Promise<void>;
}

export interface PresenceOptions extends RoomOptions {
  readonly identity: Identity;
  readonly now?: () => number;
  /** Shown to the other visitors and signed with the announcement. See isValidPlanetName. */
  readonly planetName?: string;
}

interface PresenceTransport {
  makeAction(
    name: string,
  ): [
    (data: unknown, targetPeers?: string) => Promise<unknown>,
    (receiver: (data: unknown, peerId: string) => void) => void,
  ];
  onPeerJoin(listener: (peerId: string) => void): void;
  onPeerLeave(listener: (peerId: string) => void): void;
  leave(): Promise<void>;
}

interface Core {
  handles: number;
  readonly listeners: Set<(view: PresenceView) => void>;
  readonly started: Promise<void>;
  view(): PresenceView;
  stop(): Promise<void>;
}

/** Trystero returns the same room per appId, so handles share one session. */
const cores = new Map<string, Core>();
const stopping = new Map<string, Promise<void>>();

export async function hashParticipant(publicKey: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(publicKey));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function createCore(appId: string, options: PresenceOptions): Core {
  const now = options.now ?? (() => Date.now());
  const relayUrls = validateRelayUrls(options.relayUrls) ?? DEFAULT_RELAY_URLS;
  const sessions = new Map<string, PresenceSession>();
  const rtcPeers = new Set<string>();
  const localPeers = new Set<string>();
  const windows = new Map<string, WindowEntry[]>();
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const listeners = new Set<(view: PresenceView) => void>();
  let transport: PresenceTransport | undefined;
  let channel: BroadcastChannel | undefined;
  let sendLocalLeave: (() => void) | undefined;
  let failed = false;
  let closed = false;

  const isPresent = (peerId: string): boolean => rtcPeers.has(peerId) || localPeers.has(peerId);

  const view = (): PresenceView => {
    const list = [...sessions.values()].sort(
      (first, second) =>
        first.joinedAt - second.joinedAt || first.sessionId.localeCompare(second.sessionId),
    );
    const offline = failed || (typeof navigator !== 'undefined' && !navigator.onLine);
    return {
      sessions: list,
      count: list.length,
      state: closed ? 'closed' : list.length > 1 ? 'connected' : offline ? 'offline' : 'searching',
    };
  };

  const publish = (): void => {
    const next = view();
    for (const listener of listeners) {
      try {
        listener(next);
      } catch {
        // One UI subscriber must not interrupt presence.
      }
    }
  };

  const accept = async (data: unknown, peerId: string): Promise<boolean> => {
    const admission = admitEvent(windows.get(peerId) ?? [], now(), 1, ANNOUNCE_LIMITS);
    if (!admission.admitted) return false;
    windows.set(peerId, [...admission.entries]);
    const announcement = parsePresenceAnnouncement(data, now());
    if (!announcement) return false;
    const { publicKey, joinedAt, planetName, signature } = announcement;
    // Verified against the sender's transport id: a replayed announcement fails.
    const signed = canonicalPresenceBytes({ appId, sessionId: peerId, publicKey, joinedAt, planetName });
    if (!(await verifyBytes(publicKey, signature, signed))) return false;
    const participantHash = await hashParticipant(publicKey);
    if (closed || !isPresent(peerId)) return false;
    if (!sessions.has(peerId) && sessions.size >= MAX_SESSIONS) return false;
    sessions.set(peerId, {
      sessionId: peerId,
      participantHash,
      joinedAt,
      ...(planetName === undefined ? {} : { planetName }),
      self: false,
    });
    publish();
    return true;
  };

  const start = async (): Promise<void> => {
    await stopping.get(appId);
    const { publicKey } = options.identity;
    const { planetName } = options;
    const named = planetName === undefined ? {} : { planetName };
    const joinedAt = now();
    const participantHash = await hashParticipant(publicKey);

    let ownSessionId: string;
    let joinRoomFn: ((config: Record<string, unknown>, roomId: string) => unknown) | undefined;
    try {
      const trystero = await import('trystero');
      ownSessionId = trystero.selfId;
      joinRoomFn = trystero.joinRoom as unknown as (config: Record<string, unknown>, roomId: string) => unknown;
    } catch {
      failed = true;
      ownSessionId =
        typeof globalThis.crypto?.randomUUID === 'function'
          ? `local-${globalThis.crypto.randomUUID()}`
          : `local-${Math.random().toString(36).slice(2)}`;
    }

    // Sign before joining so that listeners register right after transport opens.
    const signature = await signBytes(
      options.identity,
      canonicalPresenceBytes({ appId, sessionId: ownSessionId, publicKey, joinedAt, planetName }),
    );
    if (closed) return;

    const ownPayload = { publicKey, joinedAt, ...named, signature };
    sessions.set(ownSessionId, { sessionId: ownSessionId, participantHash, joinedAt, ...named, self: true });

    if (typeof BroadcastChannel === 'function') {
      try {
        const bc = new BroadcastChannel(`${appId}:${PRESENCE_ROOM}`);
        channel = bc;
        let leaveSent = false;
        const sendLocal = (kind: 'hello' | 'announce' | 'leave'): void => {
          if (kind === 'leave') {
            if (leaveSent) return;
            leaveSent = true;
          }
          try {
            bc.postMessage(
              kind === 'leave'
                ? { kind, sessionId: ownSessionId }
                : { kind, sessionId: ownSessionId, payload: ownPayload },
            );
          } catch {
            // Channel already closed or detached.
          }
        };
        sendLocalLeave = () => sendLocal('leave');
        bc.onmessage = (event: MessageEvent<unknown>) => {
          if (closed) return;
          const msg = event.data as { kind?: unknown; sessionId?: unknown; payload?: unknown } | null;
          if (!msg || typeof msg !== 'object' || typeof msg.sessionId !== 'string') return;
          const peerId = msg.sessionId;
          if (!peerId || peerId === ownSessionId) return;
          if (msg.kind === 'hello' || msg.kind === 'announce') {
            localPeers.add(peerId);
            if (msg.kind === 'hello') sendLocal('announce');
            void accept(msg.payload, peerId).then((accepted) => {
              if (!accepted && !sessions.has(peerId)) localPeers.delete(peerId);
            });
          } else if (msg.kind === 'leave') {
            localPeers.delete(peerId);
            rtcPeers.delete(peerId);
            windows.delete(peerId);
            if (sessions.delete(peerId)) publish();
          }
        };
        sendLocal('hello');
      } catch {
        // BroadcastChannel blocked or unavailable: continue with Trystero/local-only.
      }
    }

    if (joinRoomFn) {
      try {
        transport = joinRoomFn(
          {
            appId,
            relayUrls,
            ...(options.rtcConfig ? { rtcConfig: options.rtcConfig } : {}),
          },
          PRESENCE_ROOM,
        ) as unknown as PresenceTransport;
        const [send, receive] = transport.makeAction(PRESENCE_ACTION);
        const announce = (peerId: string, attempt: number): void => {
          if (closed || !rtcPeers.has(peerId)) return;
          void send(ownPayload, peerId).catch(() => {
            if (closed || attempt >= ANNOUNCE_ATTEMPTS) return;
            const timer = setTimeout(() => {
              timers.delete(timer);
              announce(peerId, attempt + 1);
            }, ANNOUNCE_RETRY_MS);
            timers.add(timer);
          });
        };
        transport.onPeerJoin((peerId) => {
          rtcPeers.add(peerId);
          announce(peerId, 1);
        });
        transport.onPeerLeave((peerId) => {
          rtcPeers.delete(peerId);
          if (!localPeers.has(peerId)) {
            windows.delete(peerId);
            if (sessions.delete(peerId)) publish();
          }
        });
        receive((data, peerId) => void accept(data, peerId));
      } catch {
        failed = true;
      }
    }

    publish();
  };

  const onPageHide = (): void => {
    if (closed) return;
    sendLocalLeave?.();
    void transport?.leave().catch(() => undefined);
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('online', publish);
    window.addEventListener('offline', publish);
    window.addEventListener('pagehide', onPageHide);
  }
  const started = start();

  return {
    handles: 0,
    listeners,
    started,
    view,
    stop: async () => {
      closed = true;
      timers.forEach(clearTimeout);
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', publish);
        window.removeEventListener('offline', publish);
        window.removeEventListener('pagehide', onPageHide);
      }
      await started.catch(() => undefined);
      sendLocalLeave?.();
      try {
        channel?.close();
      } catch {
        // Already closed.
      }
      channel = undefined;
      await transport?.leave();
      rtcPeers.clear();
      localPeers.clear();
      sessions.clear();
    },
  };
}

/** Join the museum hall. Never waits for peers. Close it when the page leaves. */
export async function openPresence(options: PresenceOptions): Promise<Presence> {
  if (options.planetName !== undefined && !isValidPlanetName(options.planetName)) {
    throw new TypeError('Nom de planète invalide.');
  }
  const appId = `${options.appId ?? APP_ID}-presence`;
  const core = cores.get(appId) ?? createCore(appId, options);
  cores.set(appId, core);
  core.handles += 1;
  await core.started;

  const own = new Set<(view: PresenceView) => void>();
  let closed = false;
  return {
    getView: () => core.view(),
    subscribe: (listener) => {
      const wrapped = (view: PresenceView): void => listener(view);
      own.add(wrapped);
      core.listeners.add(wrapped);
      listener(core.view());
      return () => {
        own.delete(wrapped);
        core.listeners.delete(wrapped);
      };
    },
    close: async () => {
      if (closed) return;
      closed = true;
      own.forEach((listener) => core.listeners.delete(listener));
      core.handles -= 1;
      if (core.handles > 0) return;
      cores.delete(appId);
      const done = core.stop().catch(() => undefined);
      stopping.set(appId, done);
      await done;
      if (stopping.get(appId) === done) stopping.delete(appId);
    },
  };
}
