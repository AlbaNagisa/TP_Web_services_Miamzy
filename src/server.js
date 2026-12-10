const fs = require('node:fs');
const path = require('node:path');
const { openDatabase } = require('./db');
const { ensureSeeded } = require('./seed');
const { createApp } = require('./app');

const port = Number(process.env.PORT) || 3000;
const file = process.env.DB_FILE || path.join(__dirname, '..', 'data', 'miamzy.db');
const rateLimit = {
  max: Number(process.env.RATE_LIMIT_MAX) || 100,
  windowMs: Number(process.env.RATE_LIMIT_WINDOW_MS) || 60000,
};

fs.mkdirSync(path.dirname(file), { recursive: true });
const db = openDatabase(file);
ensureSeeded(db);

createApp({ db, rateLimit }).listen(port, () => {
  console.log(`API Miamzy sur http://localhost:${port} (limite : ${rateLimit.max} requêtes par ${rateLimit.windowMs / 1000} s et par client)`);
});
