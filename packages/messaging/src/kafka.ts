import {
  Admin,
  Consumer,
  MessagesStreamFallbackModes,
  MessagesStreamModes,
  Producer,
  stringDeserializers,
  stringSerializers,
} from '@platformatic/kafka';

import type { EventBus, EventHandler } from './event-bus.js';
import { EVENT_TYPES, parseEvent } from './events.js';
import type { DomainEvent, EventOf, EventType } from './events.js';
import { silentLogger } from './logger.js';
import type { Logger } from './logger.js';

export function kafkaTopic(type: EventType): string {
  return `collector.${type}`;
}

/**
 * Kafka : chaque événement est ajouté à un journal (topic) conservé sur disque.
 * Chaque service (consumer group) lit le journal à son rythme et mémorise sa position (offset) :
 * un nouveau service peut relire tout l'historique.
 */
export class KafkaEventBus implements EventBus {
  private readonly consumers: Consumer<string, string, string, string>[] = [];

  private readonly brokers: string[];
  private readonly clientId: string;
  private readonly producer: Producer<string, string, string, string>;
  private readonly logger: Logger;

  private constructor(
    brokers: string[],
    clientId: string,
    producer: Producer<string, string, string, string>,
    logger: Logger,
  ) {
    this.brokers = brokers;
    this.clientId = clientId;
    this.producer = producer;
    this.logger = logger;
  }

  static async connect(
    brokers: string[],
    clientId: string,
    logger: Logger = silentLogger,
  ): Promise<KafkaEventBus> {
    await ensureTopics(brokers, clientId);
    const producer = new Producer({
      clientId,
      bootstrapBrokers: brokers,
      serializers: stringSerializers,
    });
    return new KafkaEventBus(brokers, clientId, producer, logger);
  }

  async publish(event: DomainEvent): Promise<void> {
    await this.producer.send({
      messages: [
        {
          topic: kafkaTopic(event.type),
          // Même clé = même partition : l'ordre des événements d'un article est garanti
          key: event.articleId,
          value: JSON.stringify(event),
        },
      ],
    });
  }

  async subscribe<T extends EventType>(
    type: T,
    group: string,
    handler: EventHandler<EventOf<T>>,
  ): Promise<void> {
    const consumer = new Consumer({
      groupId: group,
      clientId: `${this.clientId}-${group}`,
      bootstrapBrokers: this.brokers,
      deserializers: stringDeserializers,
    });
    this.consumers.push(consumer);

    const stream = await consumer.consume({
      topics: [kafkaTopic(type)],
      // Reprend à la dernière position validée ; un nouveau groupe lit tout l'historique
      mode: MessagesStreamModes.COMMITTED,
      fallbackMode: MessagesStreamFallbackModes.EARLIEST,
      autocommit: false,
    });

    void (async () => {
      try {
        for await (const message of stream) {
          await this.handle(message.value, handler as EventHandler);
          // Kafka n'a pas d'acquittement par message : on valide la position après traitement
          await message.commit();
        }
      } catch (error) {
        this.logger.error({ err: error, group }, 'Arrêt de la consommation Kafka');
      }
    })();
    this.logger.info({ topic: kafkaTopic(type), group }, 'Abonnement Kafka actif');
  }

  async close(): Promise<void> {
    await Promise.all(this.consumers.map((consumer) => consumer.close(true)));
    await this.producer.close();
  }

  private async handle(raw: string, handler: EventHandler): Promise<void> {
    let event: DomainEvent;
    try {
      // Un topic par type d'événement ; le contenu, lui, est toujours validé
      event = parseEvent(raw);
    } catch (error) {
      // Pas de file des rejets native : le message est ignoré (il reste lisible dans le journal)
      this.logger.warn({ err: error }, 'Message invalide ignoré');
      return;
    }
    try {
      await handler(event);
    } catch (error) {
      this.logger.error({ err: error, event }, 'Échec du traitement, message ignoré');
    }
  }
}

async function ensureTopics(brokers: string[], clientId: string): Promise<void> {
  const admin = new Admin({ clientId: `${clientId}-admin`, bootstrapBrokers: brokers });
  try {
    const existing = new Set(await admin.listTopics());
    const missing = EVENT_TYPES.map(kafkaTopic).filter((topic) => !existing.has(topic));
    if (missing.length > 0) {
      try {
        // 3 partitions : jusqu'à 3 instances d'un même service peuvent consommer en parallèle
        await admin.createTopics({ topics: missing, partitions: 3, replicas: 1 });
      } catch (error) {
        // Plusieurs services démarrent en même temps et créent le même topic : si un autre
        // l'a créé entre-temps, ce n'est pas une erreur (création idempotente)
        const now = new Set(await admin.listTopics());
        if (!missing.every((topic) => now.has(topic))) {
          throw error;
        }
      }
    }
  } finally {
    await admin.close();
  }
}
