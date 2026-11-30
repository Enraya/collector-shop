import { InMemoryEventBus } from '@collector/messaging';
import type { ArticlePriceChanged } from '@collector/messaging';
import { beforeEach, describe, expect, it } from 'vitest';

import { buildApp, startConsumer } from '../src/app.js';
import { formatEuros, NotificationStore, notifyWatchers, Watchlist } from '../src/notifications.js';

function priceChanged(articleId: string, oldPrice: number, newPrice: number): ArticlePriceChanged {
  return {
    type: 'article.price-changed',
    articleId,
    title: 'Baskets Air Jordan 1',
    sellerId: 'seller-2',
    oldPrice,
    newPrice,
    occurredAt: '2026-11-30T10:00:00.000Z',
  };
}

describe('notifyWatchers', () => {
  it('notifie chaque acheteur qui suit l’article', () => {
    const store = new NotificationStore();
    const created = notifyWatchers(priceChanged('a2', 120000, 99000), new Watchlist(), store);

    expect(created.map((n) => n.userId).sort()).toEqual(['buyer-1', 'buyer-2']);
    expect(created[0]).toMatchObject({
      kind: 'price-drop',
      message: 'Le prix de « Baskets Air Jordan 1 » a baissé : 1 200,00 € → 990,00 €',
    });
  });

  it('signale aussi une hausse de prix', () => {
    const store = new NotificationStore();
    const [notification] = notifyWatchers(priceChanged('a1', 100, 200), new Watchlist(), store);
    expect(notification?.kind).toBe('price-increase');
    expect(notification?.message).toContain('a augmenté');
  });

  it('ne notifie personne si l’article n’est pas suivi', () => {
    const store = new NotificationStore();
    expect(notifyWatchers(priceChanged('a3', 100, 50), new Watchlist(), store)).toEqual([]);
  });

  it('formate les montants en euros', () => {
    expect(formatEuros(123456)).toBe('1 234,56 €');
  });
});

describe('consommation des événements', () => {
  it('crée les notifications à la réception d’un changement de prix', async () => {
    const bus = new InMemoryEventBus();
    const { watchlist, store } = buildApp();
    await startConsumer(bus, watchlist, store);

    await bus.publish(priceChanged('a1', 45000, 39900));

    expect(store.list('buyer-1')).toHaveLength(1);
    expect(store.list('buyer-2')).toHaveLength(0);
  });
});

describe('API', () => {
  let ctx: ReturnType<typeof buildApp>;

  beforeEach(() => {
    ctx = buildApp();
  });

  it('répond au contrôle de santé', async () => {
    expect((await ctx.app.inject('/health')).json()).toEqual({
      status: 'ok',
      service: 'notification',
    });
  });

  it('liste les notifications du titulaire, les plus récentes en premier', async () => {
    notifyWatchers(priceChanged('a1', 300, 200), ctx.watchlist, ctx.store);
    notifyWatchers(priceChanged('a1', 200, 100), ctx.watchlist, ctx.store);

    const response = await ctx.app.inject({
      url: '/users/buyer-1/notifications',
      headers: { 'x-user-id': 'buyer-1' },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json<{ message: string }[]>();
    expect(body).toHaveLength(2);
    expect(body[0]?.message).toContain('2,00 € → 1,00 €');
  });

  it('interdit de lire les notifications d’un autre acheteur', async () => {
    const response = await ctx.app.inject({
      url: '/users/buyer-1/notifications',
      headers: { 'x-user-id': 'buyer-2' },
    });
    expect(response.statusCode).toBe(403);
  });

  it('exige l’identité de l’acheteur', async () => {
    expect((await ctx.app.inject('/users/buyer-1/notifications')).statusCode).toBe(400);
  });

  it('ajoute un article suivi', async () => {
    const response = await ctx.app.inject({
      method: 'PUT',
      url: '/users/buyer-3/watchlist/a3',
      headers: { 'x-user-id': 'buyer-3' },
    });
    expect(response.statusCode).toBe(204);
    expect(ctx.watchlist.watchers('a3')).toEqual(['buyer-3']);
  });

  it('interdit de modifier la liste d’un autre acheteur', async () => {
    const response = await ctx.app.inject({
      method: 'PUT',
      url: '/users/buyer-3/watchlist/a3',
      headers: { 'x-user-id': 'buyer-1' },
    });
    expect(response.statusCode).toBe(403);
    expect(ctx.watchlist.watchers('a3')).toEqual([]);
  });
});
