import type { DomainEvent, EventOf, EventType } from './events.js';

export type EventHandler<E extends DomainEvent = DomainEvent> = (event: E) => Promise<void>;

/**
 * Bus d'événements, indépendant du broker utilisé.
 *
 * `group` identifie le service abonné : chaque groupe reçoit une copie de chaque événement
 * (diffusion). C'est une file dédiée avec RabbitMQ, un consumer group avec Kafka.
 */
export interface EventBus {
  publish(event: DomainEvent): Promise<void>;
  subscribe<T extends EventType>(
    type: T,
    group: string,
    handler: EventHandler<EventOf<T>>,
  ): Promise<void>;
  close(): Promise<void>;
}
