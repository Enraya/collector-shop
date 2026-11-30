import type { EventBus } from '@collector/messaging';
import Fastify from 'fastify';
import type { FastifyServerOptions } from 'fastify';

import { NotificationStore, notifyWatchers, Watchlist } from './notifications.js';

export interface NotificationDeps {
  readonly watchlist?: Watchlist;
  readonly store?: NotificationStore;
  readonly logger?: FastifyServerOptions['loggerInstance'];
}

const ID = { type: 'string', pattern: '^[a-zA-Z0-9_-]{1,64}$' } as const;

/** Abonnement au bus : chaque changement de prix notifie les acheteurs qui suivent l'article */
export async function startConsumer(
  bus: EventBus,
  watchlist: Watchlist,
  store: NotificationStore,
): Promise<void> {
  await bus.subscribe('article.price-changed', 'notification', (event) => {
    notifyWatchers(event, watchlist, store);
    return Promise.resolve();
  });
}

export function buildApp({
  watchlist = new Watchlist(),
  store = new NotificationStore(),
  logger,
}: NotificationDeps = {}) {
  const app = Fastify({
    ...(logger ? { loggerInstance: logger } : { logger: false }),
    bodyLimit: 16 * 1024,
    ajv: { customOptions: { coerceTypes: false, removeAdditional: false } },
  });

  // Un acheteur ne voit que son propre espace.
  // L'identité (x-user-id) est posée par la passerelle après authentification (hors périmètre de la démo).
  const ownerOnly = {
    type: 'object',
    required: ['x-user-id'],
    properties: { 'x-user-id': ID },
  } as const;

  app.get('/health', () => ({ status: 'ok', service: 'notification' }));

  app.get<{ Params: { userId: string } }>(
    '/users/:userId/notifications',
    {
      schema: {
        params: { type: 'object', required: ['userId'], properties: { userId: ID } },
        headers: ownerOnly,
      },
    },
    async (request, reply) => {
      if (request.headers['x-user-id'] !== request.params.userId) {
        return reply.code(403).send({ error: 'Accès réservé au titulaire du compte' });
      }
      return store.list(request.params.userId);
    },
  );

  app.put<{ Params: { userId: string; articleId: string } }>(
    '/users/:userId/watchlist/:articleId',
    {
      schema: {
        params: {
          type: 'object',
          required: ['userId', 'articleId'],
          properties: { userId: ID, articleId: ID },
        },
        headers: ownerOnly,
      },
    },
    async (request, reply) => {
      if (request.headers['x-user-id'] !== request.params.userId) {
        return reply.code(403).send({ error: 'Accès réservé au titulaire du compte' });
      }
      watchlist.watch(request.params.userId, request.params.articleId);
      return reply.code(204).send();
    },
  );

  return { app, watchlist, store };
}
