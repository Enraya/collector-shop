import { describe, expect, it } from 'vitest';

import { brokerConfigFromEnv, createEventBus, InMemoryEventBus } from '../src/index.js';

describe('brokerConfigFromEnv', () => {
  it('utilise le bus en mémoire par défaut', () => {
    expect(brokerConfigFromEnv({}, 'catalog')).toEqual({ kind: 'memory' });
  });

  it('lit la configuration RabbitMQ', () => {
    expect(
      brokerConfigFromEnv({ EVENT_BROKER: 'rabbitmq', RABBITMQ_URL: 'amqp://rabbitmq' }, 'catalog'),
    ).toEqual({ kind: 'rabbitmq', url: 'amqp://rabbitmq' });
  });

  it('lit la liste des brokers Kafka', () => {
    expect(
      brokerConfigFromEnv({ EVENT_BROKER: 'kafka', KAFKA_BROKERS: 'k1:9092, k2:9092,' }, 'fraud'),
    ).toEqual({ kind: 'kafka', brokers: ['k1:9092', 'k2:9092'], clientId: 'fraud' });
  });

  it.each([
    [{ EVENT_BROKER: 'rabbitmq' }, 'RABBITMQ_URL'],
    [{ EVENT_BROKER: 'kafka' }, 'KAFKA_BROKERS'],
    [{ EVENT_BROKER: 'kafka', KAFKA_BROKERS: ' , ' }, 'KAFKA_BROKERS'],
    [{ EVENT_BROKER: 'nats' }, 'EVENT_BROKER inconnu'],
  ])('refuse une configuration incomplète ou inconnue (%o)', (env, message) => {
    expect(() => brokerConfigFromEnv(env, 'catalog')).toThrow(message);
  });
});

describe('createEventBus', () => {
  it('crée un bus en mémoire', async () => {
    const bus = await createEventBus({ kind: 'memory' });
    expect(bus).toBeInstanceOf(InMemoryEventBus);
    await bus.close();
  });
});
