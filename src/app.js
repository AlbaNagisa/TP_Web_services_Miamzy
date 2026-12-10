const express = require('express');
const { inTransaction } = require('./db');
const { Problem, sendProblem } = require('./problem');
const { createRateLimiter } = require('./rateLimit');

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;
const MAX_QUANTITY = 50;
const MAX_LATITUDE = 90;
const MAX_LONGITUDE = 180;
const COURIER_POSITION_PATH = '/v1/couriers/:courierId/position';
const IDEMPOTENCY_RETENTION_MS = 24 * 60 * 60 * 1000;
const ORDER_COLUMNS = 'id, user_id, restaurant_id, status, total_cents, discount_cents, promo_code, created_at';

const isPositiveInt = (value) => Number.isInteger(value) && value > 0;

const isCoordinate = (value, bound) => typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= bound;

function readJsonObject(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new Problem(400, 'Corps de requête invalide', 'Envoyez un objet JSON avec l\'en-tête Content-Type: application/json.');
  }
  return body;
}

function parseId(raw, name) {
  const id = /^\d+$/.test(raw) ? Number(raw) : 0;
  if (!isPositiveInt(id)) throw new Problem(400, 'Identifiant invalide', `${name} doit être un entier positif.`);
  return id;
}

function parsePageSize(raw) {
  if (raw === undefined) return DEFAULT_PAGE_SIZE;
  const requested = /^\d+$/.test(raw) ? Number(raw) : 0;
  if (!isPositiveInt(requested)) throw new Problem(400, 'Paramètre invalide', 'limit doit être un entier positif.');
  return Math.min(requested, MAX_PAGE_SIZE);
}

function parseCursor(raw) {
  if (raw === undefined) return 0;
  const afterId = /^\d+$/.test(raw) ? Number(raw) : 0;
  if (!isPositiveInt(afterId)) throw new Problem(400, 'Paramètre invalide', 'cursor doit être la valeur next_cursor reçue dans la page précédente.');
  return afterId;
}

const toOrderSummary = (order) => ({
  id: order.id,
  restaurant_id: order.restaurant_id,
  user_id: order.user_id,
  status: order.status,
  total_cents: order.total_cents,
  discount_cents: order.discount_cents,
  promo_code: order.promo_code,
  created_at: order.created_at,
});

const toOrderItem = (item) => ({
  menu_item_id: item.menu_item_id,
  name: item.name,
  unit_price_cents: item.unit_price_cents,
  quantity: item.quantity,
});

const toOrder = (order, items) => ({ ...toOrderSummary(order), items: items.map(toOrderItem) });

const toUser = (user) => ({ id: user.id, first_name: user.first_name });

const toPayment = (payment) => ({
  id: payment.id,
  order_id: payment.order_id,
  amount_cents: payment.amount_cents,
  status: payment.status,
  created_at: payment.created_at,
});

function createApp({ db, rateLimit = { max: 100, windowMs: 60000 }, courierRateLimit = { max: 10, windowMs: 10000 } }) {
  const app = express();
  app.use(COURIER_POSITION_PATH, createRateLimiter({ ...courierRateLimit, clientOf: (req) => req.params.courierId }));
  app.use(createRateLimiter(rateLimit));
  app.use(express.json());

  const findOrder = (orderId) => {
    const order = db.prepare(`SELECT ${ORDER_COLUMNS} FROM orders WHERE id = ?`).get(orderId);
    if (!order) throw new Problem(404, 'Commande introuvable', `Aucune commande ne porte l'identifiant ${orderId}.`);
    return order;
  };

  const findOrderItems = (orderId) =>
    db.prepare('SELECT menu_item_id, name, unit_price_cents, quantity FROM order_items WHERE order_id = ?').all(orderId);

  function readCart(body, restaurantId) {
    if (!Array.isArray(body.items) || body.items.length === 0) {
      throw new Problem(422, 'Panier vide', 'Ajoutez au moins un article dans items, par exemple { "menu_item_id": 1, "quantity": 1 }.');
    }
    return body.items.map((line, index) => {
      if (!line || !isPositiveInt(line.menu_item_id)) {
        throw new Problem(422, 'Article invalide', `items[${index}].menu_item_id doit être un entier positif.`);
      }
      if (!isPositiveInt(line.quantity) || line.quantity > MAX_QUANTITY) {
        throw new Problem(422, 'Quantité invalide', `items[${index}].quantity doit être un entier entre 1 et ${MAX_QUANTITY}.`);
      }
      const menuItem = db.prepare('SELECT id, name, price_cents FROM menu_items WHERE id = ? AND restaurant_id = ?').get(line.menu_item_id, restaurantId);
      if (!menuItem) {
        throw new Problem(422, 'Article inconnu', `L'article ${line.menu_item_id} n'est pas à la carte du restaurant ${restaurantId}.`);
      }
      return { menuItem, quantity: line.quantity };
    });
  }

  function readDiscount(promoCode, subtotalCents) {
    if (promoCode === undefined || promoCode === null) return { code: null, discountCents: 0 };
    const promo = typeof promoCode === 'string' ? db.prepare('SELECT code, percent FROM promo_codes WHERE code = ?').get(promoCode) : undefined;
    if (!promo) throw new Problem(422, 'Code promo inconnu', 'Ce code promo n\'existe pas. Vérifiez-le ou retirez promo_code de la commande.');
    return { code: promo.code, discountCents: Math.round((subtotalCents * promo.percent) / 100) };
  }

  app.get('/v1/orders', (req, res) => {
    const limit = parsePageSize(req.query.limit);
    const afterId = parseCursor(req.query.cursor);
    const rows = db.prepare(`SELECT ${ORDER_COLUMNS} FROM orders WHERE id > ? ORDER BY id LIMIT ?`).all(afterId, limit + 1);
    const page = rows.slice(0, limit);
    const nextCursor = rows.length > limit ? String(page[page.length - 1].id) : null;
    res.json({ data: page.map(toOrderSummary), limit, next_cursor: nextCursor });
  });

  app.get('/v1/orders/:orderId', (req, res) => {
    const order = findOrder(parseId(req.params.orderId, 'orderId'));
    res.json(toOrder(order, findOrderItems(order.id)));
  });

  app.post('/v1/restaurants/:restaurantId/orders', (req, res) => {
    const restaurantId = parseId(req.params.restaurantId, 'restaurantId');
    const body = readJsonObject(req.body);
    if (!db.prepare('SELECT id FROM restaurants WHERE id = ?').get(restaurantId)) {
      throw new Problem(404, 'Restaurant introuvable', `Aucun restaurant ne porte l'identifiant ${restaurantId}.`);
    }
    if (!isPositiveInt(body.user_id) || !db.prepare('SELECT id FROM users WHERE id = ?').get(body.user_id)) {
      throw new Problem(422, 'Utilisateur inconnu', 'user_id doit être l\'identifiant d\'un utilisateur existant.');
    }
    const cart = readCart(body, restaurantId);
    const subtotalCents = cart.reduce((sum, line) => sum + line.menuItem.price_cents * line.quantity, 0);
    const discount = readDiscount(body.promo_code, subtotalCents);

    const orderId = inTransaction(db, () => {
      const created = db
        .prepare('INSERT INTO orders (user_id, restaurant_id, status, total_cents, discount_cents, promo_code, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(body.user_id, restaurantId, 'pending', subtotalCents - discount.discountCents, discount.discountCents, discount.code, new Date().toISOString());
      const insertItem = db.prepare('INSERT INTO order_items (order_id, menu_item_id, name, unit_price_cents, quantity) VALUES (?, ?, ?, ?, ?)');
      cart.forEach((line) => insertItem.run(created.lastInsertRowid, line.menuItem.id, line.menuItem.name, line.menuItem.price_cents, line.quantity));
      return Number(created.lastInsertRowid);
    });

    res.status(201).location(`/v1/orders/${orderId}`).json(toOrder(findOrder(orderId), findOrderItems(orderId)));
  });

  app.post('/v1/orders/:orderId/payments', (req, res) => {
    const orderId = parseId(req.params.orderId, 'orderId');
    const key = req.get('Idempotency-Key');
    if (!key || key.length < 8 || key.length > 100) {
      throw new Problem(400, 'Clé d\'idempotence manquante', 'Ajoutez l\'en-tête Idempotency-Key : un UUID généré une fois par intention de paiement, et renvoyé tel quel à chaque nouvel essai.');
    }

    const cutoff = new Date(Date.now() - IDEMPOTENCY_RETENTION_MS).toISOString();
    const replay = db.prepare('SELECT order_id, response_status, response_body FROM idempotency_keys WHERE key = ? AND created_at > ?').get(key, cutoff);
    if (replay) {
      if (replay.order_id !== orderId) {
        throw new Problem(422, 'Clé déjà utilisée', 'Cette clé d\'idempotence a servi pour une autre commande. Générez une nouvelle clé.');
      }
      return res.status(replay.response_status).type('application/json').send(replay.response_body);
    }

    const order = findOrder(orderId);
    if (order.status !== 'pending') {
      throw new Problem(409, 'Commande déjà payée', `La commande ${orderId} a déjà été payée. Aucun nouveau débit n'a été effectué.`);
    }

    const responseBody = inTransaction(db, () => {
      const createdAt = new Date().toISOString();
      const created = db.prepare('INSERT INTO payments (order_id, amount_cents, status, created_at) VALUES (?, ?, ?, ?)').run(orderId, order.total_cents, 'succeeded', createdAt);
      db.prepare('UPDATE orders SET status = ? WHERE id = ?').run('paid', orderId);
      const body = JSON.stringify(toPayment({ id: Number(created.lastInsertRowid), order_id: orderId, amount_cents: order.total_cents, status: 'succeeded', created_at: createdAt }));
      db.prepare('DELETE FROM idempotency_keys WHERE created_at <= ?').run(cutoff);
      db.prepare('INSERT INTO idempotency_keys (key, order_id, response_status, response_body, created_at) VALUES (?, ?, ?, ?, ?)').run(key, orderId, 201, body, createdAt);
      return body;
    });

    res.status(201).type('application/json').send(responseBody);
  });

  app.get('/v1/users/:userId', (req, res) => {
    const userId = parseId(req.params.userId, 'userId');
    const user = db.prepare('SELECT id, first_name FROM users WHERE id = ?').get(userId);
    if (!user) throw new Problem(404, 'Utilisateur introuvable', `Aucun utilisateur ne porte l'identifiant ${userId}.`);
    res.json(toUser(user));
  });

  app.put(COURIER_POSITION_PATH, (req, res) => {
    const courierId = parseId(req.params.courierId, 'courierId');
    const body = readJsonObject(req.body);
    if (!isCoordinate(body.latitude, MAX_LATITUDE) || !isCoordinate(body.longitude, MAX_LONGITUDE)) {
      throw new Problem(422, 'Position invalide', `latitude doit être un nombre entre -${MAX_LATITUDE} et ${MAX_LATITUDE}, longitude un nombre entre -${MAX_LONGITUDE} et ${MAX_LONGITUDE}, en degrés décimaux.`);
    }
    if (!db.prepare('SELECT id FROM couriers WHERE id = ?').get(courierId)) {
      throw new Problem(404, 'Livreur introuvable', `Aucun livreur ne porte l'identifiant ${courierId}.`);
    }
    const recordedAt = new Date().toISOString();
    db.prepare('INSERT INTO courier_positions (courier_id, latitude, longitude, recorded_at) VALUES (?, ?, ?, ?) ON CONFLICT(courier_id) DO UPDATE SET latitude = excluded.latitude, longitude = excluded.longitude, recorded_at = excluded.recorded_at')
      .run(courierId, body.latitude, body.longitude, recordedAt);
    res.json({ courier_id: courierId, latitude: body.latitude, longitude: body.longitude, recorded_at: recordedAt });
  });

  app.use((req, res) => {
    sendProblem(res, new Problem(404, 'Route introuvable', `${req.method} ${req.path} n'existe pas. Consultez openapi.yaml.`));
  });

  app.use((error, req, res, next) => {
    if (error instanceof Problem) return sendProblem(res, error);
    if (error.type === 'entity.parse.failed') {
      return sendProblem(res, new Problem(400, 'JSON illisible', 'Le corps de la requête n\'est pas du JSON valide. Vérifiez les guillemets, les virgules et les accolades.'));
    }
    console.error(error);
    return sendProblem(res, new Problem(500, 'Erreur interne', 'Le serveur a rencontré un problème. Réessayez dans quelques instants.'));
  });

  return app;
}

module.exports = { createApp, MAX_PAGE_SIZE, DEFAULT_PAGE_SIZE };
