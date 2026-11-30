#!/usr/bin/env node
/**
 * Test de bout en bout : rejoue le scénario de démo à travers le reverse proxy.
 * Prérequis : la pile docker compose est démarrée (voir README).
 * Usage : node scripts/e2e.mjs [url de base, défaut http://localhost:8080]
 */
import assert from 'node:assert/strict';

const BASE = process.argv[2] ?? process.env.E2E_BASE_URL ?? 'http://localhost:8080';
const TIMEOUT_MS = 30_000;

async function call(path, { method = 'GET', headers = {}, body } = {}) {
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...headers },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await response.text();
  return {
    status: response.status,
    headers: response.headers,
    body: text ? JSON.parse(text) : null,
  };
}

async function eventually(description, check) {
  const start = Date.now();
  for (;;) {
    const result = await check();
    if (result) return result;
    if (Date.now() - start > TIMEOUT_MS) throw new Error(`Délai dépassé : ${description}`);
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
}

async function step(title, fn) {
  try {
    await fn();
    console.log(`✔ ${title}`);
  } catch (error) {
    console.error(`✖ ${title}\n  ${error.message}`);
    process.exitCode = 1;
    throw error;
  }
}

try {
  await step('La passerelle et les trois services répondent', async () => {
    for (const path of [
      '/health',
      '/api/catalog/health',
      '/api/notifications/health',
      '/api/fraud/health',
    ]) {
      const { status, body } = await call(path);
      assert.equal(status, 200, path);
      assert.equal(body.status, 'ok', path);
    }
  });

  await step('La passerelle ajoute les en-têtes de sécurité et cache sa version', async () => {
    const { headers } = await call('/api/catalog/articles');
    assert.equal(headers.get('x-content-type-options'), 'nosniff');
    assert.equal(headers.get('x-frame-options'), 'DENY');
    assert.ok(headers.get('x-request-id'), 'x-request-id attendu');
    assert.equal(headers.get('server'), 'nginx');
  });

  await step('Le catalogue est public', async () => {
    const { status, body } = await call('/api/catalog/articles');
    assert.equal(status, 200);
    assert.ok(body.some((article) => article.id === 'a2'));
  });

  await step("Un autre vendeur ne peut pas modifier le prix d'un article", async () => {
    const { status } = await call('/api/catalog/articles/a2/price', {
      method: 'PATCH',
      headers: { 'x-seller-id': 'seller-1' },
      body: { price: 1 },
    });
    assert.equal(status, 403);
  });

  await step('Une baisse de prix notifie les acheteurs qui suivent l’article', async () => {
    const { body: article } = await call('/api/catalog/articles/a2');
    const newPrice = article.price - 100;
    const { status } = await call('/api/catalog/articles/a2/price', {
      method: 'PATCH',
      headers: { 'x-seller-id': 'seller-2' },
      body: { price: newPrice },
    });
    assert.equal(status, 200);

    const expected = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' })
      .format(newPrice / 100)
      .replace(/\s/g, ' ');
    await eventually('notification de buyer-1', async () => {
      const { body } = await call('/api/notifications/users/buyer-1/notifications', {
        headers: { 'x-user-id': 'buyer-1' },
      });
      return body.some((n) => n.articleId === 'a2' && n.message.includes(expected));
    });
  });

  await step("Un prix d'appât déclenche une alerte de fraude", async () => {
    const { body: article } = await call('/api/catalog/articles/a1');
    const baitPrice = Math.max(1, Math.round(article.price * 0.05));
    await call('/api/catalog/articles/a1/price', {
      method: 'PATCH',
      headers: { 'x-seller-id': 'seller-1' },
      body: { price: baitPrice },
    });
    await eventually('alerte bait-price', async () => {
      const { body } = await call('/api/fraud/alerts', { headers: { 'x-role': 'admin' } });
      return body.some((alert) => alert.articleId === 'a1' && alert.newPrice === baitPrice);
    });
    // Remet un prix normal pour pouvoir rejouer le scénario
    await call('/api/catalog/articles/a1/price', {
      method: 'PATCH',
      headers: { 'x-seller-id': 'seller-1' },
      body: { price: 45000 },
    });
  });

  await step('Les alertes de fraude sont réservées au back-office', async () => {
    const { status } = await call('/api/fraud/alerts', { headers: { 'x-role': 'buyer' } });
    assert.equal(status, 403);
  });

  await step('Une route inconnue renvoie 404', async () => {
    assert.equal((await call('/api/inconnue')).status, 404);
  });

  console.log('\nScénario de bout en bout réussi');
} catch {
  console.error('\nScénario de bout en bout en échec');
}
