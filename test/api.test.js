const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { openDatabase } = require('../src/db');
const { seed } = require('../src/seed');
const { createApp, MAX_PAGE_SIZE, DEFAULT_PAGE_SIZE } = require('../src/app');

const SENSITIVE_FIELDS = ['email', 'phone', 'password_hash', 'last_name'];
const PROBLEM_FIELDS = ['detail', 'status', 'title', 'type'];
const SEEDED_ORDERS = 300;

let db;
let server;
let baseUrl;

async function startServer(app) {
  const listening = app.listen(0);
  await new Promise((resolve) => listening.once('listening', resolve));
  return listening;
}

async function call(method, path, { body, headers = {}, rawBody, url = baseUrl } = {}) {
  const response = await fetch(`${url}${path}`, {
    method,
    headers: { ...(body || rawBody ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: rawBody ?? (body ? JSON.stringify(body) : undefined),
  });
  const text = await response.text();
  return { status: response.status, headers: response.headers, text, body: text ? JSON.parse(text) : null };
}

function assertProblem(response, status) {
  assert.equal(response.status, status);
  assert.match(response.headers.get('content-type'), /application\/problem\+json/);
  assert.deepEqual(Object.keys(response.body).sort(), PROBLEM_FIELDS);
  assert.equal(response.body.status, status);
  assert.ok(response.body.detail.length > 10);
}

const countPayments = (orderId) => db.prepare('SELECT COUNT(*) AS total FROM payments WHERE order_id = ?').get(orderId).total;

async function createOrder(extra = {}) {
  return call('POST', '/v1/restaurants/1/orders', { body: { user_id: 1, items: [{ menu_item_id: 1, quantity: 2 }], ...extra } });
}

before(async () => {
  db = openDatabase();
  seed(db, { restaurants: 3, users: 5, orders: SEEDED_ORDERS });
  server = await startServer(createApp({ db, rateLimit: { max: 100000, windowMs: 60000 } }));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

const sendPosition = (courierId, latitude) => call('PUT', `/v1/couriers/${courierId}/position`, { body: { latitude, longitude: 4.85 } });

test('le même paiement envoyé 3 fois avec la même clé ne débite qu\'une fois', async () => {
  const order = (await createOrder()).body;
  const headers = { 'Idempotency-Key': 'cle-test-0001' };

  const attempts = [];
  for (let index = 0; index < 3; index += 1) {
    attempts.push(await call('POST', `/v1/orders/${order.id}/payments`, { headers }));
  }

  assert.equal(countPayments(order.id), 1);
  assert.deepEqual(attempts.map((attempt) => attempt.status), [201, 201, 201]);
  assert.equal(attempts[1].text, attempts[0].text);
  assert.equal(attempts[2].text, attempts[0].text);
  assert.equal(attempts[0].body.amount_cents, order.total_cents);
});

test('une clé différente crée un nouveau paiement, un paiement sans clé est refusé', async () => {
  const first = (await createOrder()).body;
  const second = (await createOrder()).body;

  const paidFirst = await call('POST', `/v1/orders/${first.id}/payments`, { headers: { 'Idempotency-Key': 'cle-test-0002' } });
  const paidSecond = await call('POST', `/v1/orders/${second.id}/payments`, { headers: { 'Idempotency-Key': 'cle-test-0003' } });
  const withoutKey = await call('POST', `/v1/orders/${first.id}/payments`);

  assert.equal(paidFirst.status, 201);
  assert.equal(paidSecond.status, 201);
  assert.notEqual(paidSecond.body.id, paidFirst.body.id);
  assertProblem(withoutKey, 400);
  assert.match(withoutKey.body.detail, /Idempotency-Key/);
  assert.equal(countPayments(first.id), 1);
});

test('la liste des commandes est paginée et plafonnée', async () => {
  const firstPage = await call('GET', '/v1/orders');
  const secondPage = await call('GET', `/v1/orders?cursor=${firstPage.body.next_cursor}`);
  const greedy = await call('GET', '/v1/orders?limit=100000');

  assert.equal(firstPage.body.data.length, DEFAULT_PAGE_SIZE);
  assert.equal(secondPage.body.data.length, DEFAULT_PAGE_SIZE);
  assert.equal(secondPage.body.data[0].id, firstPage.body.data[DEFAULT_PAGE_SIZE - 1].id + 1);
  assert.equal(greedy.status, 200);
  assert.equal(greedy.body.data.length, MAX_PAGE_SIZE);
  assert.equal(greedy.body.limit, MAX_PAGE_SIZE);
});

test('le profil et la commande ne laissent sortir aucune donnée sensible', async () => {
  const profile = await call('GET', '/v1/users/1');
  const order = await call('GET', '/v1/orders/1');
  const stored = db.prepare('SELECT email, phone, password_hash FROM users WHERE id = 1').get();

  assert.equal(profile.status, 200);
  assert.deepEqual(Object.keys(profile.body).sort(), ['first_name', 'id']);
  [profile, order].forEach((response) => {
    SENSITIVE_FIELDS.forEach((field) => assert.ok(!response.text.includes(`"${field}"`)));
    Object.values(stored).forEach((value) => assert.ok(!response.text.includes(value)));
  });
});

test('toutes les erreurs ont la même forme et le bon code', async () => {
  const unknownOrder = await call('GET', '/v1/orders/999999');
  const emptyCart = await call('POST', '/v1/restaurants/1/orders', { body: { user_id: 1, items: [] } });
  const brokenJson = await call('POST', '/v1/restaurants/1/orders', { rawBody: '{ "user_id": 1, "items": [' });

  assertProblem(unknownOrder, 404);
  assertProblem(emptyCart, 422);
  assert.match(emptyCart.body.detail, /au moins un article/);
  assertProblem(brokenJson, 400);
});

test('créer une commande renvoie 201, et le code promo réduit le prix sans rien changer sans code', async () => {
  const unitPrice = db.prepare('SELECT price_cents FROM menu_items WHERE id = 1').get().price_cents;
  const plain = await createOrder();
  const discounted = await createOrder({ promo_code: 'BIENVENUE10' });
  const unknownCode = await createOrder({ promo_code: 'INCONNU' });

  assert.equal(plain.status, 201);
  assert.equal(plain.headers.get('location'), `/v1/orders/${plain.body.id}`);
  assert.equal(plain.body.total_cents, unitPrice * 2);
  assert.equal(plain.body.discount_cents, 0);
  assert.equal(plain.body.promo_code, null);
  assert.equal(discounted.body.discount_cents, Math.round(unitPrice * 2 * 0.1));
  assert.equal(discounted.body.total_cents, unitPrice * 2 - discounted.body.discount_cents);
  assertProblem(unknownCode, 422);
});

test('un client qui dépasse la limite reçoit 429 sans bloquer les autres', async () => {
  const limited = await startServer(createApp({ db, rateLimit: { max: 5, windowMs: 60000 } }));
  const url = `http://127.0.0.1:${limited.address().port}`;
  const noisy = { 'X-Api-Key': 'client-emballe' };

  const statuses = [];
  for (let index = 0; index < 8; index += 1) {
    statuses.push((await call('GET', '/v1/orders/1', { headers: noisy, url })).status);
  }
  const refused = await call('GET', '/v1/orders/1', { headers: noisy, url });
  const quiet = await call('GET', '/v1/orders/1', { headers: { 'X-Api-Key': 'client-calme' }, url });
  limited.close();

  assert.deepEqual(statuses, [200, 200, 200, 200, 200, 429, 429, 429]);
  assertProblem(refused, 429);
  assert.ok(Number(refused.headers.get('retry-after')) > 0);
  assert.equal(quiet.status, 200);
});

test('un livreur qui envoie 50 positions d\'un coup reçoit 429 sans ralentir les autres', async () => {
  const statuses = [];
  for (let index = 0; index < 50; index += 1) {
    statuses.push((await sendPosition(1, 45 + index / 1000)).status);
  }
  const refused = await sendPosition(1, 46);
  const otherCourier = await sendPosition(2, 45.5);
  const unknownCourier = await sendPosition(999999, 45.5);
  const outOfRange = await sendPosition(3, 123);
  const stored = db.prepare('SELECT latitude FROM courier_positions WHERE courier_id = 1').get();

  assert.equal(statuses.filter((status) => status === 200).length, 10);
  assert.equal(statuses.filter((status) => status === 429).length, 40);
  assertProblem(refused, 429);
  assert.ok(Number(refused.headers.get('retry-after')) > 0);
  assert.equal(stored.latitude, 45.009);
  assert.equal(otherCourier.status, 200);
  assert.deepEqual(Object.keys(otherCourier.body).sort(), ['courier_id', 'latitude', 'longitude', 'recorded_at']);
  assertProblem(unknownCourier, 404);
  assertProblem(outOfRange, 422);
});
