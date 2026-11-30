import { InMemoryEventBus } from '@collector/messaging';
import type { DomainEvent } from '@collector/messaging';
import { beforeEach, describe, expect, it } from 'vitest';

import { buildApp } from '../src/app.js';
import { ArticleNotFoundError, ArticleRepository } from '../src/articles.js';

let bus: InMemoryEventBus;
let published: DomainEvent[];
let app: ReturnType<typeof buildApp>;

beforeEach(async () => {
  bus = new InMemoryEventBus();
  published = [];
  await bus.subscribe('article.price-changed', 'test', (event) => {
    published.push(event);
    return Promise.resolve();
  });
  app = buildApp({ bus });
});

function changePrice(id: string, price: unknown, sellerId?: string) {
  return app.inject({
    method: 'PATCH',
    url: `/articles/${id}/price`,
    headers: sellerId ? { 'x-seller-id': sellerId } : {},
    payload: { price },
  });
}

describe('lecture du catalogue', () => {
  it('répond au contrôle de santé', async () => {
    const response = await app.inject('/health');
    expect(response.json()).toEqual({ status: 'ok', service: 'catalog' });
  });

  it('liste les articles sans authentification', async () => {
    const response = await app.inject('/articles');
    expect(response.statusCode).toBe(200);
    expect(response.json()).toHaveLength(3);
  });

  it('renvoie un article par son identifiant', async () => {
    const response = await app.inject('/articles/a1');
    expect(response.json()).toMatchObject({ id: 'a1', price: 45000 });
  });

  it('renvoie 404 pour un article inconnu', async () => {
    expect((await app.inject('/articles/zzz')).statusCode).toBe(404);
  });

  it('refuse un identifiant mal formé', async () => {
    expect((await app.inject('/articles/a1%27%20OR%201=1')).statusCode).toBe(400);
  });
});

describe('modification du prix', () => {
  it('met à jour le prix et publie un événement', async () => {
    const response = await changePrice('a1', 39900, 'seller-1');

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ id: 'a1', price: 39900 });
    expect(published).toEqual([
      expect.objectContaining({
        type: 'article.price-changed',
        articleId: 'a1',
        sellerId: 'seller-1',
        oldPrice: 45000,
        newPrice: 39900,
      }),
    ]);
  });

  it('ne publie rien si le prix ne change pas', async () => {
    const response = await changePrice('a1', 45000, 'seller-1');
    expect(response.statusCode).toBe(200);
    expect(published).toEqual([]);
  });

  it('refuse la modification par un autre vendeur', async () => {
    const response = await changePrice('a1', 1, 'seller-2');
    expect(response.statusCode).toBe(403);
    expect(published).toEqual([]);
  });

  it('exige l’identité du vendeur', async () => {
    expect((await changePrice('a1', 39900)).statusCode).toBe(400);
  });

  it('renvoie 404 pour un article inconnu', async () => {
    expect((await changePrice('zzz', 100, 'seller-1')).statusCode).toBe(404);
  });

  it.each([0, -5, 12.5, '100', null])('refuse le prix invalide %o', async (price) => {
    expect((await changePrice('a1', price, 'seller-1')).statusCode).toBe(400);
    expect(published).toEqual([]);
  });

  it('refuse les champs inattendus dans le corps', async () => {
    const response = await app.inject({
      method: 'PATCH',
      url: '/articles/a1/price',
      headers: { 'x-seller-id': 'seller-1' },
      payload: { price: 100, sellerId: 'seller-2' },
    });
    expect(response.statusCode).toBe(400);
  });
});

describe('ArticleRepository', () => {
  it('signale un article introuvable', () => {
    expect(() => new ArticleRepository([]).updatePrice('x', 1)).toThrow(ArticleNotFoundError);
  });
});
