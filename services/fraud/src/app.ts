import type { EventBus } from '@collector/messaging';
import Fastify from 'fastify';
import type { FastifyBaseLogger, FastifyServerOptions } from 'fastify';

import { AlertStore, DEFAULT_RULES, evaluate } from './rules.js';
import type { FraudRules } from './rules.js';

export interface FraudDeps {
  readonly store?: AlertStore;
  readonly logger?: FastifyServerOptions['loggerInstance'];
}

/** Abonnement au bus : chaque changement de prix est évalué par les règles de détection */
export async function startConsumer(
  bus: EventBus,
  store: AlertStore,
  rules: FraudRules = DEFAULT_RULES,
  logger?: Pick<FastifyBaseLogger, 'warn'>,
): Promise<void> {
  await bus.subscribe('article.price-changed', 'fraud', (event) => {
    const alert = evaluate(event, rules);
    if (alert) {
      store.add(alert);
      logger?.warn({ alert }, 'Alerte de fraude');
    }
    return Promise.resolve();
  });
}

export function buildApp({ store = new AlertStore(), logger }: FraudDeps = {}) {
  const app = Fastify({
    ...(logger ? { loggerInstance: logger } : { logger: false }),
    bodyLimit: 16 * 1024,
    ajv: { customOptions: { coerceTypes: false, removeAdditional: false } },
  });

  app.get('/health', () => ({ status: 'ok', service: 'fraud' }));

  // Back-office : réservé aux administrateurs.
  // Le rôle (x-role) est posé par la passerelle après authentification (hors périmètre de la démo).
  app.get(
    '/alerts',
    {
      schema: {
        headers: {
          type: 'object',
          required: ['x-role'],
          properties: { 'x-role': { type: 'string', maxLength: 32 } },
        },
      },
    },
    async (request, reply) => {
      if (request.headers['x-role'] !== 'admin') {
        return reply.code(403).send({ error: 'Accès réservé au back-office' });
      }
      return store.list();
    },
  );

  return { app, store };
}
