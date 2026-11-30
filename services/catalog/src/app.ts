import type { EventBus } from '@collector/messaging';
import Fastify from 'fastify';
import type { FastifyInstance, FastifyServerOptions } from 'fastify';

import { ArticleRepository } from './articles.js';

export interface CatalogDeps {
  readonly bus: EventBus;
  readonly repository?: ArticleRepository;
  readonly logger?: FastifyServerOptions['loggerInstance'];
}

const idParams = {
  type: 'object',
  required: ['id'],
  properties: { id: { type: 'string', pattern: '^[a-zA-Z0-9_-]{1,64}$' } },
} as const;

export function buildApp({ bus, repository = new ArticleRepository(), logger }: CatalogDeps) {
  const app: FastifyInstance = Fastify({
    ...(logger ? { loggerInstance: logger } : { logger: false }),
    // Corps de requête limité : un catalogue n'a pas besoin de gros envois JSON
    bodyLimit: 16 * 1024,
    // Validation stricte : pas de conversion implicite ("100" → 100) ni de suppression silencieuse
    // des champs inconnus. Une requête non conforme est refusée (400).
    ajv: { customOptions: { coerceTypes: false, removeAdditional: false } },
  });

  app.get('/health', () => ({ status: 'ok', service: 'catalog' }));

  // Parcours du catalogue : public, sans authentification (exigence Collector)
  app.get('/articles', () => repository.list());

  app.get<{ Params: { id: string } }>(
    '/articles/:id',
    { schema: { params: idParams } },
    async (request, reply) => {
      const article = repository.find(request.params.id);
      if (!article) {
        return reply.code(404).send({ error: 'Article introuvable' });
      }
      return article;
    },
  );

  // Modification du prix : réservée au vendeur de l'article.
  // L'identité (x-seller-id) est posée par la passerelle après authentification (hors périmètre de la démo).
  app.patch<{ Params: { id: string }; Body: { price: number } }>(
    '/articles/:id/price',
    {
      schema: {
        params: idParams,
        headers: {
          type: 'object',
          required: ['x-seller-id'],
          properties: { 'x-seller-id': { type: 'string', minLength: 1, maxLength: 64 } },
        },
        body: {
          type: 'object',
          required: ['price'],
          additionalProperties: false,
          properties: { price: { type: 'integer', minimum: 1, maximum: 100_000_000 } },
        },
      },
    },
    async (request, reply) => {
      const article = repository.find(request.params.id);
      if (!article) {
        return reply.code(404).send({ error: 'Article introuvable' });
      }
      if (article.sellerId !== request.headers['x-seller-id']) {
        return reply
          .code(403)
          .send({ error: "Seul le vendeur de l'article peut modifier son prix" });
      }
      if (article.price === request.body.price) {
        return article;
      }

      const { before, after } = repository.updatePrice(article.id, request.body.price);
      await bus.publish({
        type: 'article.price-changed',
        articleId: after.id,
        title: after.title,
        sellerId: after.sellerId,
        oldPrice: before.price,
        newPrice: after.price,
        occurredAt: new Date().toISOString(),
      });
      request.log.info(
        { articleId: after.id, oldPrice: before.price, newPrice: after.price },
        'Prix modifié',
      );
      return after;
    },
  );

  return app;
}
