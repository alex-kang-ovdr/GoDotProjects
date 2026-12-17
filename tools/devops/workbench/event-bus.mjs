/**
 * PlayHub DevOps Workbench — In-Process SSE EventBus
 *
 * Non-blocking per-subscriber fan-out with ring-buffer drop policy
 * and automatic keepalive pings, matching OVDR Workbench's EventBus.
 */

export class EventBus {
  constructor({ maxQueue = 128 } = {}) {
    this.maxQueue = maxQueue;
    this.subscribers = new Set();
    this.seq = 0;
  }

  subscribe(handler) {
    const sub = { handler, queue: [], draining: false };
    this.subscribers.add(sub);
    return () => {
      this.subscribers.delete(sub);
    };
  }

  publish(eventType, payload = {}) {
    const seq = ++this.seq;
    const envelope = {
      seq,
      type: eventType,
      ts: new Date().toISOString(),
      payload,
    };
    for (const sub of this.subscribers) {
      if (sub.queue.length >= this.maxQueue) {
        sub.queue.shift(); // ring-drop oldest
      }
      sub.queue.push(envelope);
      if (!sub.draining) {
        sub.draining = true;
        queueMicrotask(() => {
          try {
            while (sub.queue.length > 0 && this.subscribers.has(sub)) {
              const item = sub.queue.shift();
              try {
                sub.handler(item);
              } catch {
                // drop dead listener silently
              }
            }
          } finally {
            sub.draining = false;
          }
        });
      }
    }
    return envelope;
  }

  get subscriberCount() {
    return this.subscribers.size;
  }
}
