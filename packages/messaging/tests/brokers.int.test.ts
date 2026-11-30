/**
 * Tests de contrat : le même scénario est joué sur RabbitMQ et sur Kafka (vrais brokers dans Docker).
 * Les différences de comportement entre les deux brokers sont testées explicitement.
 */
import { Producer, stringSerializers } from '@platformatic/kafka';
import { KafkaContainer } from '@testcontainers/kafka';
import { RabbitMQContainer } from '@testcontainers/rabbitmq';
import { connect } from 'amqplib';
import type { StartedTestContainer } from 'testcontainers';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { KafkaEventBus, kafkaTopic, RABBITMQ_EXCHANGE, RabbitMqEventBus } from '../src/index.js';
import type { ArticlePriceChanged, EventBus } from '../src/index.js';

interface BrokerHarness {
  readonly bus: EventBus;
  /** Publie un message brut, sans passer par le bus (pour simuler un producteur défaillant) */
  publishRaw(content: string): Promise<void>;
  /** Nombre de messages dans la file des rejets d'un groupe (RabbitMQ uniquement) */
  deadLetters?(group: string): Promise<number>;
  stop(): Promise<void>;
}

async function startRabbitMq(): Promise<BrokerHarness> {
  const container = await new RabbitMQContainer('rabbitmq:4-alpine').start();
  const url = container.getAmqpUrl();
  const bus = await RabbitMqEventBus.connect(url);
  const raw = await connect(url);
  const channel = await raw.createConfirmChannel();
  return {
    bus,
    async publishRaw(content) {
      channel.publish(RABBITMQ_EXCHANGE, 'article.price-changed', Buffer.from(content));
      await channel.waitForConfirms();
    },
    async deadLetters(group) {
      const { messageCount } = await channel.checkQueue(`${group}.article.price-changed.dead`);
      return messageCount;
    },
    async stop() {
      await bus.close();
      await raw.close();
      await container.stop();
    },
  };
}

async function startKafka(): Promise<BrokerHarness> {
  // Image 8.x : mode KRaft (sans ZooKeeper) activé automatiquement par le module
  const container: StartedTestContainer = await new KafkaContainer(
    'confluentinc/cp-kafka:8.0.0',
  ).start();
  const brokers = [`${container.getHost()}:${String(container.getMappedPort(9093))}`];
  const bus = await KafkaEventBus.connect(brokers, 'tests');
  const producer = new Producer({
    clientId: 'tests-raw',
    bootstrapBrokers: brokers,
    serializers: stringSerializers,
  });
  return {
    bus,
    async publishRaw(content) {
      await producer.send({
        messages: [{ topic: kafkaTopic('article.price-changed'), key: 'raw', value: content }],
      });
    },
    async stop() {
      await bus.close();
      await producer.close();
      await container.stop();
    },
  };
}

function priceChanged(articleId: string, newPrice = 9000): ArticlePriceChanged {
  return {
    type: 'article.price-changed',
    articleId,
    title: `Article ${articleId}`,
    sellerId: 'seller-1',
    oldPrice: 10000,
    newPrice,
    occurredAt: new Date().toISOString(),
  };
}

const WAIT = { timeout: 30_000, interval: 200 };

describe.each([
  { name: 'RabbitMQ', start: startRabbitMq, replaysHistory: false },
  { name: 'Kafka', start: startKafka, replaysHistory: true },
])('$name', ({ start, replaysHistory }) => {
  let broker: BrokerHarness;

  beforeAll(async () => {
    broker = await start();
  });

  afterAll(async () => {
    await broker.stop();
  });

  it('diffuse chaque événement à tous les services abonnés', async () => {
    const notification: string[] = [];
    const fraud: string[] = [];
    await broker.bus.subscribe('article.price-changed', 'notification', (event) => {
      notification.push(event.articleId);
      return Promise.resolve();
    });
    await broker.bus.subscribe('article.price-changed', 'fraud', (event) => {
      fraud.push(event.articleId);
      return Promise.resolve();
    });

    await broker.bus.publish(priceChanged('fan-out'));

    await vi.waitFor(() => {
      expect(notification).toContain('fan-out');
      expect(fraud).toContain('fan-out');
    }, WAIT);
  });

  it('écarte un message invalide sans bloquer les suivants', async () => {
    const received: string[] = [];
    await broker.bus.subscribe('article.price-changed', 'robustness', (event) => {
      received.push(event.articleId);
      return Promise.resolve();
    });

    await broker.publishRaw('{"type":"article.price-changed","articleId":"pirate"}');
    await broker.bus.publish(priceChanged('after-invalid'));

    await vi.waitFor(() => {
      expect(received).toContain('after-invalid');
    }, WAIT);
    expect(received).not.toContain('pirate');
    if (broker.deadLetters) {
      await vi.waitFor(async () => {
        expect(await broker.deadLetters?.('robustness')).toBeGreaterThanOrEqual(1);
      }, WAIT);
    }
  });

  it(
    replaysHistory
      ? 'un nouveau service relit les événements publiés avant son arrivée'
      : 'un nouveau service ne reçoit que les événements publiés après son arrivée',
    async () => {
      await broker.bus.publish(priceChanged('history'));

      const received: string[] = [];
      await broker.bus.subscribe('article.price-changed', 'late-comer', (event) => {
        received.push(event.articleId);
        return Promise.resolve();
      });
      await broker.bus.publish(priceChanged('after-join'));

      await vi.waitFor(() => {
        expect(received).toContain('after-join');
      }, WAIT);
      expect(received.includes('history')).toBe(replaysHistory);
    },
  );
});
