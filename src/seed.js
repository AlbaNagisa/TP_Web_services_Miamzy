const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { openDatabase, inTransaction } = require('./db');

const FIRST_NAMES = ['Lina', 'Samir', 'Léa', 'Tom', 'Sarah', 'Karim', 'Inès', 'Hugo', 'Maya', 'Noé'];
const LAST_NAMES = ['Martin', 'Bernard', 'Dubois', 'Moreau', 'Laurent', 'Garcia', 'Roux', 'Fournier'];
const CITIES = ['Lyon', 'Nantes', 'Lille', 'Bordeaux', 'Toulouse'];
const KITCHENS = ['Burger', 'Pizza', 'Sushi', 'Tacos', 'Bowl', 'Wok', 'Crêpe', 'Curry', 'Bagel', 'Kebab'];
const DISHES = ['Menu classique', 'Menu maxi', 'Formule midi', 'Plat du jour', 'Dessert maison'];
const PROMO_CODES = [['BIENVENUE10', 10], ['MIAM20', 20]];
const PENDING_ORDERS = 200;
const DEFAULT_COURIERS = 50;
const FIRST_ORDER_TIME = Date.UTC(2026, 0, 1, 11, 0, 0);
const MINUTES_BETWEEN_ORDERS = 90;

function createRandom(seed) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

function hashPassword(password, salt) {
  const hash = crypto.scryptSync(password, salt, 32, { N: 1024 }).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

const countRows = (db, table) => db.prepare(`SELECT COUNT(*) AS total FROM ${table}`).get().total;

function insertCouriers(db, total) {
  const insertCourier = db.prepare('INSERT INTO couriers (id, first_name) VALUES (?, ?)');
  for (let id = 1; id <= total; id += 1) insertCourier.run(id, FIRST_NAMES[id % FIRST_NAMES.length]);
}

function seed(db, { restaurants = 20, users = 200, orders = 5000, couriers = DEFAULT_COURIERS } = {}) {
  const random = createRandom(42);
  const pick = (max) => 1 + Math.floor(random() * max);

  inTransaction(db, () => {
    db.exec('DELETE FROM courier_positions; DELETE FROM couriers; DELETE FROM idempotency_keys; DELETE FROM payments; DELETE FROM order_items; DELETE FROM orders; DELETE FROM menu_items; DELETE FROM restaurants; DELETE FROM users; DELETE FROM promo_codes;');

    const insertPromo = db.prepare('INSERT INTO promo_codes (code, percent) VALUES (?, ?)');
    PROMO_CODES.forEach(([code, percent]) => insertPromo.run(code, percent));

    insertCouriers(db, couriers);

    const insertUser = db.prepare('INSERT INTO users (id, first_name, last_name, email, phone, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)');
    for (let id = 1; id <= users; id += 1) {
      const firstName = FIRST_NAMES[id % FIRST_NAMES.length];
      const lastName = LAST_NAMES[id % LAST_NAMES.length];
      const phone = `06 ${String(10000000 + id).match(/\d{2}/g).join(' ')}`;
      insertUser.run(id, firstName, lastName, `user${id}@miamzy.test`, phone, hashPassword(`secret-${id}`, `salt-${id}`), new Date(FIRST_ORDER_TIME).toISOString());
    }

    const insertRestaurant = db.prepare('INSERT INTO restaurants (id, name, city) VALUES (?, ?, ?)');
    const insertMenuItem = db.prepare('INSERT INTO menu_items (id, restaurant_id, name, price_cents) VALUES (?, ?, ?, ?)');
    const menu = new Map();
    for (let id = 1; id <= restaurants; id += 1) {
      const kitchen = KITCHENS[(id - 1) % KITCHENS.length];
      insertRestaurant.run(id, `${kitchen} ${CITIES[id % CITIES.length]} ${id}`, CITIES[id % CITIES.length]);
      DISHES.forEach((dish, index) => {
        const item = { id: (id - 1) * DISHES.length + index + 1, name: `${dish} ${kitchen}`, priceCents: 590 + index * 300 + (id % 4) * 100 };
        insertMenuItem.run(item.id, id, item.name, item.priceCents);
        menu.set(item.id, item);
      });
    }

    const insertOrder = db.prepare('INSERT INTO orders (id, user_id, restaurant_id, status, total_cents, discount_cents, promo_code, created_at) VALUES (?, ?, ?, ?, ?, 0, NULL, ?)');
    const insertItem = db.prepare('INSERT INTO order_items (order_id, menu_item_id, name, unit_price_cents, quantity) VALUES (?, ?, ?, ?, ?)');
    const insertPayment = db.prepare('INSERT INTO payments (order_id, amount_cents, status, created_at) VALUES (?, ?, ?, ?)');
    for (let id = 1; id <= orders; id += 1) {
      const restaurantId = pick(restaurants);
      const createdAt = new Date(FIRST_ORDER_TIME + id * MINUTES_BETWEEN_ORDERS * 60000).toISOString();
      const status = id > orders - PENDING_ORDERS ? 'pending' : 'delivered';
      const firstItemId = (restaurantId - 1) * DISHES.length + 1;
      const lines = Array.from({ length: pick(3) }, (unused, index) => ({ item: menu.get(firstItemId + index), quantity: pick(3) }));
      const totalCents = lines.reduce((sum, line) => sum + line.item.priceCents * line.quantity, 0);
      insertOrder.run(id, pick(users), restaurantId, status, totalCents, createdAt);
      lines.forEach((line) => insertItem.run(id, line.item.id, line.item.name, line.item.priceCents, line.quantity));
      if (status === 'delivered') insertPayment.run(id, totalCents, 'succeeded', createdAt);
    }
  });
}

function ensureSeeded(db) {
  if (countRows(db, 'orders') === 0) return seed(db);
  if (countRows(db, 'couriers') === 0) inTransaction(db, () => insertCouriers(db, DEFAULT_COURIERS));
}

if (require.main === module) {
  const file = process.env.DB_FILE || path.join(__dirname, '..', 'data', 'miamzy.db');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = openDatabase(file);
  seed(db);
  console.log(`Base prête : ${countRows(db, 'restaurants')} restaurants, ${countRows(db, 'users')} utilisateurs, ${countRows(db, 'orders')} commandes, ${countRows(db, 'couriers')} livreurs.`);
}

module.exports = { seed, ensureSeeded };
