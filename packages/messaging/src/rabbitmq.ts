import { connect } from 'amqplib';
import type { ChannelModel, ConfirmChannel, ConsumeMessage } from 'amqplib';

import type { EventBus, EventHandler } from './event-bus.js';
import { parseEvent } from './events.js';
import type { DomainEvent, EventOf, EventType } from './events.js';
import { silentLogger } from './logger.js';
import type { Logger } from './logger.js';

/** Exchange de type topic : la clé de routage est le type d'événement */
export const RABBITMQ_EXCHANGE = 'collector.events';
/** Les messages rejetés (invalides ou en échec) y sont routés pour analyse */
export const RABBITMQ_DEAD_LETTER_EXCHANGE = 'collector.events.dlx';

/**
 * RabbitMQ : le broker pousse chaque message dans la file du service (un groupe = une file),
 * puis le supprime dès qu'il est acquitté. Pas de relecture possible de l'historique.
 */
export class RabbitMqEventBus implements EventBus {
  private readonly connection: ChannelModel;
  private readonly channel: ConfirmChannel;
  private readonly logger: Logger;

  private constructor(connection: ChannelModel, channel: ConfirmChannel, logger: Logger) {
    this.connection = connection;
    this.channel = channel;
    this.logger = logger;
  }

  static async connect(url: string, logger: Logger = silentLogger): Promise<RabbitMqEventBus> {
    const connection = await connect(url);
    // Canal en mode « confirm » : le broker confirme la prise en charge de chaque message publié
    const channel = await connection.createConfirmChannel();
    await channel.assertExchange(RABBITMQ_EXCHANGE, 'topic', { durable: true });
    await channel.assertExchange(RABBITMQ_DEAD_LETTER_EXCHANGE, 'topic', { durable: true });
    await channel.prefetch(10);
    return new RabbitMqEventBus(connection, channel, logger);
  }

  async publish(event: DomainEvent): Promise<void> {
    this.channel.publish(RABBITMQ_EXCHANGE, event.type, Buffer.from(JSON.stringify(event)), {
      persistent: true,
      contentType: 'application/json',
      timestamp: Date.now(),
    });
    await this.channel.waitForConfirms();
  }

  async subscribe<T extends EventType>(
    type: T,
    group: string,
    handler: EventHandler<EventOf<T>>,
  ): Promise<void> {
    const queue = `${group}.${type}`;
    const deadLetterQueue = `${queue}.dead`;

    await this.channel.assertQueue(deadLetterQueue, { durable: true });
    await this.channel.bindQueue(deadLetterQueue, RABBITMQ_DEAD_LETTER_EXCHANGE, queue);
    await this.channel.assertQueue(queue, {
      durable: true,
      deadLetterExchange: RABBITMQ_DEAD_LETTER_EXCHANGE,
      deadLetterRoutingKey: queue,
    });
    await this.channel.bindQueue(queue, RABBITMQ_EXCHANGE, type);

    await this.channel.consume(queue, (message) => {
      if (message) {
        void this.handle(message, handler as EventHandler);
      }
    });
    this.logger.info({ queue, type }, 'Abonnement RabbitMQ actif');
  }

  async close(): Promise<void> {
    await this.channel.close();
    await this.connection.close();
  }

  private async handle(message: ConsumeMessage, handler: EventHandler): Promise<void> {
    let event: DomainEvent;
    try {
      // La clé de routage garantit le type ; le contenu, lui, est toujours validé
      event = parseEvent(message.content.toString('utf8'));
    } catch (error) {
      this.logger.warn({ err: error }, 'Message invalide envoyé en file des rejets');
      this.channel.nack(message, false, false);
      return;
    }

    try {
      await handler(event);
      this.channel.ack(message);
    } catch (error) {
      this.logger.error(
        { err: error, event },
        'Échec du traitement, message envoyé en file des rejets',
      );
      this.channel.nack(message, false, false);
    }
  }
}
