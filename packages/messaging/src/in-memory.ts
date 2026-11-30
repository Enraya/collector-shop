import type { EventBus, EventHandler } from './event-bus.js';
import type { DomainEvent, EventOf, EventType } from './events.js';

/**
 * Bus en mémoire : même comportement de diffusion que les vrais brokers, sans réseau.
 * Sert aux tests unitaires des services.
 */
export class InMemoryEventBus implements EventBus {
  private readonly handlers = new Map<EventType, Map<string, EventHandler>>();
  private closed = false;

  async publish(event: DomainEvent): Promise<void> {
    this.ensureOpen();
    const groups = this.handlers.get(event.type);
    if (!groups) {
      return;
    }
    await Promise.all([...groups.values()].map((handler) => handler(event)));
  }

  subscribe<T extends EventType>(
    type: T,
    group: string,
    handler: EventHandler<EventOf<T>>,
  ): Promise<void> {
    this.ensureOpen();
    const groups = this.handlers.get(type) ?? new Map<string, EventHandler>();
    if (groups.has(group)) {
      return Promise.reject(new Error(`Le groupe "${group}" est déjà abonné à "${type}"`));
    }
    groups.set(group, handler as EventHandler);
    this.handlers.set(type, groups);
    return Promise.resolve();
  }

  close(): Promise<void> {
    this.closed = true;
    this.handlers.clear();
    return Promise.resolve();
  }

  private ensureOpen(): void {
    if (this.closed) {
      throw new Error('Le bus est fermé');
    }
  }
}
