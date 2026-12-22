/**
 * Tiny cross-worker message bus. In multi-worker mode (API_WORKERS > 1) each
 * process has its own in-memory caches; when one worker changes data, it uses
 * this bus to tell every worker to drop the affected cache entries.
 * In single-process mode broadcast() just runs the local handlers.
 */
import cluster from "node:cluster";

type Handler = (payload: unknown) => void;
const handlers = new Map<string, Handler[]>();
const CHANNEL = "roms:bus";

export function onBroadcast(topic: string, handler: Handler) {
  const list = handlers.get(topic) ?? [];
  list.push(handler);
  handlers.set(topic, list);
}

function dispatch(topic: string, payload: unknown) {
  for (const h of handlers.get(topic) ?? []) {
    try {
      h(payload);
    } catch {
      /* cache invalidation must never throw */
    }
  }
}

export function broadcast(topic: string, payload?: unknown) {
  if (cluster.isWorker && typeof process.send === "function") {
    // Apply locally first so this worker is never stale, then tell the others.
    dispatch(topic, payload);
    if (process.connected) {
      try {
        process.send({ channel: CHANNEL, topic, payload, origin: process.pid });
      } catch {
        /* primary is shutting down; nothing to relay to */
      }
    }
  } else {
    dispatch(topic, payload);
  }
}

if (cluster.isWorker) {
  process.on("message", (msg: any) => {
    if (msg && msg.channel === CHANNEL && msg.origin !== process.pid) dispatch(msg.topic, msg.payload);
  });
}

/** Called in the primary process: relay every bus message to all workers. */
export function startClusterRelay() {
  // An unhandled 'error' event on a Worker object would crash the primary.
  cluster.on("fork", (w) => {
    w.on("error", (err) => {
      console.error(JSON.stringify({ level: 40, msg: `IPC error with worker ${w.process.pid} (ignored)`, err: String(err) }));
    });
  });
  cluster.on("message", (_worker, msg: any) => {
    if (!msg || msg.channel !== CHANNEL) return;
    for (const w of Object.values(cluster.workers ?? {})) {
      // A worker that is exiting/restarting has a closed IPC channel; sending to it
      // must never throw inside the primary (that would take every worker down).
      if (!w || !w.isConnected()) continue;
      try {
        w.send(msg, (err: Error | null) => {
          if (err) {
            /* worker went away between the check and the send: ignore */
          }
        });
      } catch {
        /* ignore: same reason */
      }
    }
  });
}
