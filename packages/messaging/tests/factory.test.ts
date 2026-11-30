import { describe, expect, it, vi } from 'vitest';

import { brokerConfigFromEnv, createEventBus, InMemoryEventBus, withRetry } from '../src/index.js';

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

describe('withRetry', () => {
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };

  it('réessaie jusqu’au succès', async () => {
    const operation = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error('ECONNREFUSED'))
      .mockRejectedValueOnce(new Error('ECONNREFUSED'))
      .mockResolvedValue('connecté');

    await expect(withRetry(operation, logger, { attempts: 5, delayMs: 1 })).resolves.toBe(
      'connecté',
    );
    expect(operation).toHaveBeenCalledTimes(3);
    expect(logger.warn).toHaveBeenCalledTimes(2);
  });

  it('abandonne après le nombre maximal de tentatives', async () => {
    const operation = vi.fn<() => Promise<string>>().mockRejectedValue(new Error('indisponible'));
    await expect(withRetry(operation, logger, { attempts: 3, delayMs: 1 })).rejects.toThrow(
      'indisponible',
    );
    expect(operation).toHaveBeenCalledTimes(3);
  });

  it('utilise les valeurs par défaut', async () => {
    await expect(withRetry(() => Promise.resolve(1), logger)).resolves.toBe(1);
  });
});
