import type { EventBus } from './event-bus.js';
import { InMemoryEventBus } from './in-memory.js';
import { KafkaEventBus } from './kafka.js';
import { silentLogger } from './logger.js';
import type { Logger } from './logger.js';
import { RabbitMqEventBus } from './rabbitmq.js';

export type BrokerKind = 'memory' | 'rabbitmq' | 'kafka';

export type BrokerConfig =
  | { readonly kind: 'memory' }
  | { readonly kind: 'rabbitmq'; readonly url: string }
  | { readonly kind: 'kafka'; readonly brokers: string[]; readonly clientId: string };

/**
 * Lit la configuration du broker depuis les variables d'environnement :
 * EVENT_BROKER (memory | rabbitmq | kafka), RABBITMQ_URL, KAFKA_BROKERS (liste séparée par des virgules).
 */
export function brokerConfigFromEnv(
  env: Record<string, string | undefined>,
  clientId: string,
): BrokerConfig {
  const kind = env.EVENT_BROKER ?? 'memory';
  switch (kind) {
    case 'memory':
      return { kind };
    case 'rabbitmq': {
      const url = env.RABBITMQ_URL;
      if (!url) {
        throw new Error('RABBITMQ_URL est requis avec EVENT_BROKER=rabbitmq');
      }
      return { kind, url };
    }
    case 'kafka': {
      const brokers = (env.KAFKA_BROKERS ?? '')
        .split(',')
        .map((broker) => broker.trim())
        .filter((broker) => broker.length > 0);
      if (brokers.length === 0) {
        throw new Error('KAFKA_BROKERS est requis avec EVENT_BROKER=kafka');
      }
      return { kind, brokers, clientId };
    }
    default:
      throw new Error(`EVENT_BROKER inconnu : ${kind} (attendu : memory, rabbitmq ou kafka)`);
  }
}

export async function createEventBus(
  config: BrokerConfig,
  logger: Logger = silentLogger,
  retry: RetryOptions = {},
): Promise<EventBus> {
  switch (config.kind) {
    case 'memory':
      return new InMemoryEventBus();
    case 'rabbitmq':
      return withRetry(() => RabbitMqEventBus.connect(config.url, logger), logger, retry);
    case 'kafka':
      return withRetry(
        () => KafkaEventBus.connect(config.brokers, config.clientId, logger),
        logger,
        retry,
      );
  }
}

export interface RetryOptions {
  readonly attempts?: number;
  readonly delayMs?: number;
}

/**
 * Relance une opération en échec avec un délai croissant. En microservices, l'ordre de démarrage
 * n'est jamais garanti : un service doit attendre son broker plutôt que s'arrêter.
 */
export async function withRetry<T>(
  operation: () => Promise<T>,
  logger: Logger,
  { attempts = 10, delayMs = 1000 }: RetryOptions = {},
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await operation();
    } catch (error) {
      if (attempt >= attempts) {
        throw error;
      }
      const wait = delayMs * attempt;
      logger.warn(
        { err: error, attempt, nextRetryMs: wait },
        'Broker indisponible, nouvelle tentative',
      );
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }
}
