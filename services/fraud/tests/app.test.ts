import { InMemoryEventBus } from '@collector/messaging';
import type { ArticlePriceChanged } from '@collector/messaging';
import { describe, expect, it, vi } from 'vitest';

import { buildApp, startConsumer } from '../src/app.js';
import { AlertStore, DEFAULT_RULES, evaluate, rulesFromEnv } from '../src/rules.js';

function priceChanged(oldPrice: number, newPrice: number): ArticlePriceChanged {
  return {
    type: 'article.price-changed',
    articleId: 'a1',
    title: 'Figurine Boba Fett',
    sellerId: 'seller-1',
    oldPrice,
    newPrice,
    occurredAt: '2026-11-30T10:00:00.000Z',
  };
}

describe('evaluate', () => {
  it.each([
    [10000, 9000, 'baisse ordinaire'],
    [10000, 15000, 'hausse de 50 % (limite incluse)'],
    [10000, 1001, 'baisse de 89,99 %'],
  ])('ne lève pas d’alerte : %i → %i (%s)', (oldPrice, newPrice) => {
    expect(evaluate(priceChanged(oldPrice, newPrice))).toBeNull();
  });

  it('détecte une hausse anormale', () => {
    expect(evaluate(priceChanged(10000, 25000))).toMatchObject({
      reason: 'abnormal-increase',
      variationPercent: 150,
      sellerId: 'seller-1',
    });
  });

  it('détecte un prix d’appât', () => {
    expect(evaluate(priceChanged(45000, 4500))).toMatchObject({
      reason: 'bait-price',
      variationPercent: -90,
    });
  });

  it('ignore un ancien prix nul', () => {
    expect(evaluate(priceChanged(0, 100))).toBeNull();
  });

  it('applique des règles personnalisées', () => {
    expect(evaluate(priceChanged(100, 120), { maxIncrease: 0.1, maxDrop: 0.9 })?.reason).toBe(
      'abnormal-increase',
    );
  });
});

describe('rulesFromEnv', () => {
  it('utilise les valeurs par défaut', () => {
    expect(rulesFromEnv({})).toEqual(DEFAULT_RULES);
    expect(rulesFromEnv({ FRAUD_MAX_INCREASE: '' })).toEqual(DEFAULT_RULES);
  });

  it('lit les seuils', () => {
    expect(rulesFromEnv({ FRAUD_MAX_INCREASE: '0.3', FRAUD_MAX_DROP: '0.8' })).toEqual({
      maxIncrease: 0.3,
      maxDrop: 0.8,
    });
  });

  it.each(['abc', '-1', '0', '50'])('refuse le seuil %s', (value) => {
    expect(() => rulesFromEnv({ FRAUD_MAX_INCREASE: value })).toThrow('FRAUD_MAX_INCREASE');
  });
});

describe('consommation des événements', () => {
  it('enregistre une alerte et la journalise', async () => {
    const bus = new InMemoryEventBus();
    const store = new AlertStore();
    const logger = { warn: vi.fn() };
    await startConsumer(bus, store, DEFAULT_RULES, logger);

    await bus.publish(priceChanged(10000, 30000));
    await bus.publish(priceChanged(10000, 9500));

    expect(store.list()).toHaveLength(1);
    expect(logger.warn).toHaveBeenCalledOnce();
  });

  it('fonctionne sans logger', async () => {
    const bus = new InMemoryEventBus();
    const store = new AlertStore();
    await startConsumer(bus, store);
    await bus.publish(priceChanged(10000, 30000));
    expect(store.list()).toHaveLength(1);
  });
});

describe('API', () => {
  it('répond au contrôle de santé', async () => {
    expect((await buildApp().app.inject('/health')).json()).toEqual({
      status: 'ok',
      service: 'fraud',
    });
  });

  it('liste les alertes pour un administrateur', async () => {
    const { app, store } = buildApp();
    const alert = evaluate(priceChanged(100, 1000));
    if (alert) store.add(alert);

    const response = await app.inject({ url: '/alerts', headers: { 'x-role': 'admin' } });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toHaveLength(1);
  });

  it('refuse l’accès sans le rôle administrateur', async () => {
    const { app } = buildApp();
    expect((await app.inject({ url: '/alerts', headers: { 'x-role': 'buyer' } })).statusCode).toBe(
      403,
    );
    expect((await app.inject('/alerts')).statusCode).toBe(400);
  });
});
