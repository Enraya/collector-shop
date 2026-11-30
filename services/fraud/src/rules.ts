import { randomUUID } from 'node:crypto';

import type { ArticlePriceChanged } from '@collector/messaging';

export interface FraudRules {
  /** Hausse maximale tolérée, ex. 0.5 = +50 % */
  readonly maxIncrease: number;
  /** Baisse à partir de laquelle le prix est suspect (prix d'appât), ex. 0.9 = -90 % */
  readonly maxDrop: number;
}

export const DEFAULT_RULES: FraudRules = { maxIncrease: 0.5, maxDrop: 0.9 };

export interface FraudAlert {
  readonly id: string;
  readonly articleId: string;
  readonly sellerId: string;
  readonly reason: 'abnormal-increase' | 'bait-price';
  readonly oldPrice: number;
  readonly newPrice: number;
  /** Variation en pourcentage, arrondie à l'unité */
  readonly variationPercent: number;
  readonly detectedAt: string;
}

/**
 * Règles simples de détection. Le service est isolé derrière le bus : il pourra être remplacé
 * par un outil du marché sans toucher au catalogue (exigence Collector).
 */
export function evaluate(
  event: ArticlePriceChanged,
  rules: FraudRules = DEFAULT_RULES,
  now: () => Date = () => new Date(),
): FraudAlert | null {
  if (event.oldPrice === 0) {
    return null;
  }
  const variation = (event.newPrice - event.oldPrice) / event.oldPrice;
  let reason: FraudAlert['reason'] | null = null;
  if (variation > rules.maxIncrease) {
    reason = 'abnormal-increase';
  } else if (-variation >= rules.maxDrop) {
    reason = 'bait-price';
  }
  if (!reason) {
    return null;
  }
  return {
    id: randomUUID(),
    articleId: event.articleId,
    sellerId: event.sellerId,
    reason,
    oldPrice: event.oldPrice,
    newPrice: event.newPrice,
    variationPercent: Math.round(variation * 100),
    detectedAt: now().toISOString(),
  };
}

export function rulesFromEnv(env: Record<string, string | undefined>): FraudRules {
  return {
    maxIncrease: ratio(env.FRAUD_MAX_INCREASE, DEFAULT_RULES.maxIncrease, 'FRAUD_MAX_INCREASE'),
    maxDrop: ratio(env.FRAUD_MAX_DROP, DEFAULT_RULES.maxDrop, 'FRAUD_MAX_DROP'),
  };
}

function ratio(raw: string | undefined, fallback: number, name: string): number {
  if (raw === undefined || raw === '') {
    return fallback;
  }
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0 || value > 10) {
    throw new Error(`${name} doit être un ratio positif (ex. 0.5), reçu : ${raw}`);
  }
  return value;
}

export class AlertStore {
  private readonly alerts: FraudAlert[] = [];

  add(alert: FraudAlert): void {
    this.alerts.unshift(alert);
  }

  list(): FraudAlert[] {
    return [...this.alerts];
  }
}
