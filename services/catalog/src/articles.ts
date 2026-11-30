export interface Article {
  readonly id: string;
  readonly title: string;
  readonly category: string;
  readonly sellerId: string;
  /** Prix en centimes */
  readonly price: number;
  /** Frais de port en centimes */
  readonly shippingCost: number;
}

/** Données de démonstration (en production : base PostgreSQL propre au service) */
export const SEED_ARTICLES: readonly Article[] = [
  {
    id: 'a1',
    title: 'Figurine Boba Fett Kenner 1979',
    category: 'figurines',
    sellerId: 'seller-1',
    price: 45000,
    shippingCost: 800,
  },
  {
    id: 'a2',
    title: 'Baskets Air Jordan 1 Chicago 1985',
    category: 'baskets',
    sellerId: 'seller-2',
    price: 120000,
    shippingCost: 1200,
  },
  {
    id: 'a3',
    title: 'Poster dédicacé Retour vers le futur',
    category: 'posters',
    sellerId: 'seller-1',
    price: 15000,
    shippingCost: 600,
  },
];

export class ArticleNotFoundError extends Error {
  override readonly name = 'ArticleNotFoundError';
}

export class ArticleRepository {
  private readonly articles = new Map<string, Article>();

  constructor(seed: readonly Article[] = SEED_ARTICLES) {
    for (const article of seed) {
      this.articles.set(article.id, article);
    }
  }

  list(): Article[] {
    return [...this.articles.values()];
  }

  find(id: string): Article | undefined {
    return this.articles.get(id);
  }

  updatePrice(id: string, price: number): { before: Article; after: Article } {
    const before = this.articles.get(id);
    if (!before) {
      throw new ArticleNotFoundError(`Article introuvable : ${id}`);
    }
    const after: Article = { ...before, price };
    this.articles.set(id, after);
    return { before, after };
  }
}
