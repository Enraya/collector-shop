import { describe, expect, it, vi } from 'vitest';

import { InMemoryEventBus } from '../src/index.js';
import type { ArticlePriceChanged } from '../src/index.js';

const event: ArticlePriceChanged = {
  type: 'article.price-changed',
  articleId: 'a1',
  title: 'Poster dédicacé',
  sellerId: 's1',
  oldPrice: 5000,
  newPrice: 4500,
  occurredAt: '2026-11-30T10:00:00.000Z',
};

describe('InMemoryEventBus', () => {
  it('diffuse un événement à chaque groupe abonné', async () => {
    const bus = new InMemoryEventBus();
    const notification = vi.fn(() => Promise.resolve());
    const fraud = vi.fn(() => Promise.resolve());
    await bus.subscribe('article.price-changed', 'notification', notification);
    await bus.subscribe('article.price-changed', 'fraud', fraud);

    await bus.publish(event);

    expect(notification).toHaveBeenCalledWith(event);
    expect(fraud).toHaveBeenCalledWith(event);
  });

  it("ne fait rien quand personne n'est abonné", async () => {
    await expect(new InMemoryEventBus().publish(event)).resolves.toBeUndefined();
  });

  it('refuse deux abonnements du même groupe', async () => {
    const bus = new InMemoryEventBus();
    await bus.subscribe('article.price-changed', 'fraud', () => Promise.resolve());
    await expect(
      bus.subscribe('article.price-changed', 'fraud', () => Promise.resolve()),
    ).rejects.toThrow('déjà abonné');
  });

  it('refuse toute opération une fois fermé', async () => {
    const bus = new InMemoryEventBus();
    await bus.close();
    await expect(bus.publish(event)).rejects.toThrow('fermé');
    expect(() => bus.subscribe('article.price-changed', 'x', () => Promise.resolve())).toThrow(
      'fermé',
    );
  });
});
