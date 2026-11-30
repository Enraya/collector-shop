/**
 * Contrat des événements métier échangés entre services.
 * Chaque service ne connaît que ce contrat, jamais les autres services.
 */

export interface ArticlePriceChanged {
  readonly type: 'article.price-changed';
  readonly articleId: string;
  readonly title: string;
  readonly sellerId: string;
  /** Prix en centimes */
  readonly oldPrice: number;
  /** Prix en centimes */
  readonly newPrice: number;
  /** Date ISO 8601 */
  readonly occurredAt: string;
}

export type DomainEvent = ArticlePriceChanged;
export type EventType = DomainEvent['type'];
export type EventOf<T extends EventType> = Extract<DomainEvent, { type: T }>;

export const EVENT_TYPES: readonly EventType[] = ['article.price-changed'];

export class InvalidEventError extends Error {
  override readonly name = 'InvalidEventError';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requireString(data: Record<string, unknown>, key: string): string {
  const value = data[key];
  if (typeof value !== 'string' || value.length === 0) {
    throw new InvalidEventError(`Champ "${key}" manquant ou invalide`);
  }
  return value;
}

function requirePrice(data: Record<string, unknown>, key: string): number {
  const value = data[key];
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new InvalidEventError(`Champ "${key}" : prix en centimes attendu`);
  }
  return value;
}

/**
 * Valide un message reçu du broker. Un message venant du réseau n'est jamais considéré comme fiable.
 */
export function parseEvent(raw: unknown): DomainEvent {
  const data: unknown = typeof raw === 'string' ? safeJsonParse(raw) : raw;
  if (!isRecord(data)) {
    throw new InvalidEventError('Un objet JSON est attendu');
  }
  if (data.type !== 'article.price-changed') {
    throw new InvalidEventError(`Type d'événement inconnu : ${String(data.type)}`);
  }
  const occurredAt = requireString(data, 'occurredAt');
  if (Number.isNaN(Date.parse(occurredAt))) {
    throw new InvalidEventError('Champ "occurredAt" : date ISO 8601 attendue');
  }
  return {
    type: 'article.price-changed',
    articleId: requireString(data, 'articleId'),
    title: requireString(data, 'title'),
    sellerId: requireString(data, 'sellerId'),
    oldPrice: requirePrice(data, 'oldPrice'),
    newPrice: requirePrice(data, 'newPrice'),
    occurredAt,
  };
}

function safeJsonParse(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new InvalidEventError('JSON invalide');
  }
}
