import { randomUUID } from 'node:crypto';

import type { ArticlePriceChanged } from '@collector/messaging';

export interface Notification {
  readonly id: string;
  readonly userId: string;
  readonly articleId: string;
  readonly kind: 'price-drop' | 'price-increase';
  readonly message: string;
  readonly createdAt: string;
}

/** Articles suivis par chaque acheteur (en production : base propre au service) */
export class Watchlist {
  private readonly byUser = new Map<string, Set<string>>();

  constructor(
    seed: Record<string, readonly string[]> = { 'buyer-1': ['a1', 'a2'], 'buyer-2': ['a2'] },
  ) {
    for (const [userId, articleIds] of Object.entries(seed)) {
      this.byUser.set(userId, new Set(articleIds));
    }
  }

  watch(userId: string, articleId: string): void {
    const articles = this.byUser.get(userId) ?? new Set<string>();
    articles.add(articleId);
    this.byUser.set(userId, articles);
  }

  watchers(articleId: string): string[] {
    return [...this.byUser.entries()]
      .filter(([, articles]) => articles.has(articleId))
      .map(([userId]) => userId);
  }
}

export class NotificationStore {
  private readonly byUser = new Map<string, Notification[]>();

  add(notification: Notification): void {
    const list = this.byUser.get(notification.userId) ?? [];
    list.unshift(notification);
    this.byUser.set(notification.userId, list);
  }

  list(userId: string): Notification[] {
    return this.byUser.get(userId) ?? [];
  }
}

const euros = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });

export function formatEuros(cents: number): string {
  // Intl utilise des espaces insécables : on garde des espaces simples pour l'affichage et les tests
  return euros.format(cents / 100).replace(/\s/g, ' ');
}

/** Crée une notification pour chaque acheteur qui suit l'article */
export function notifyWatchers(
  event: ArticlePriceChanged,
  watchlist: Watchlist,
  store: NotificationStore,
  now: () => Date = () => new Date(),
): Notification[] {
  const kind = event.newPrice < event.oldPrice ? 'price-drop' : 'price-increase';
  const verb = kind === 'price-drop' ? 'a baissé' : 'a augmenté';
  const message = `Le prix de « ${event.title} » ${verb} : ${formatEuros(event.oldPrice)} → ${formatEuros(event.newPrice)}`;

  const created = watchlist.watchers(event.articleId).map((userId) => ({
    id: randomUUID(),
    userId,
    articleId: event.articleId,
    kind,
    message,
    createdAt: now().toISOString(),
  })) satisfies Notification[];

  created.forEach((notification) => {
    store.add(notification);
  });
  return created;
}
