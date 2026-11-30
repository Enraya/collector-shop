import { describe, expect, it } from 'vitest';

import { InvalidEventError, parseEvent } from '../src/index.js';
import type { ArticlePriceChanged } from '../src/index.js';

const valid: ArticlePriceChanged = {
  type: 'article.price-changed',
  articleId: 'a1',
  title: 'Figurine Star Wars 1978',
  sellerId: 's1',
  oldPrice: 12000,
  newPrice: 9900,
  occurredAt: '2026-11-30T10:00:00.000Z',
};

describe('parseEvent', () => {
  it('accepte un objet valide', () => {
    expect(parseEvent(valid)).toEqual(valid);
  });

  it('accepte une chaîne JSON valide', () => {
    expect(parseEvent(JSON.stringify(valid))).toEqual(valid);
  });

  it('ignore les champs inconnus', () => {
    expect(parseEvent({ ...valid, injected: '<script>' })).toEqual(valid);
  });

  it.each([
    ['du JSON invalide', '{pas du json'],
    ['un tableau', []],
    ['null', null],
    ['un type inconnu', { ...valid, type: 'article.deleted' }],
    ['un identifiant vide', { ...valid, articleId: '' }],
    ['un prix négatif', { ...valid, newPrice: -1 }],
    ['un prix décimal', { ...valid, oldPrice: 99.9 }],
    ['un prix sous forme de texte', { ...valid, newPrice: '9900' }],
    ['une date invalide', { ...valid, occurredAt: 'hier' }],
  ])('refuse %s', (_label, raw) => {
    expect(() => parseEvent(raw)).toThrow(InvalidEventError);
  });
});
