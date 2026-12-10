const { Problem, sendProblem } = require('./problem');

function createRateLimiter({ max, windowMs, clientOf = (req) => req.get('X-Api-Key') || req.ip }) {
  const counters = new Map();

  const sweep = setInterval(() => {
    const now = Date.now();
    counters.forEach((counter, client) => {
      if (counter.resetAt <= now) counters.delete(client);
    });
  }, windowMs);
  sweep.unref();

  return (req, res, next) => {
    const client = clientOf(req);
    const now = Date.now();
    const current = counters.get(client);
    const counter = current && current.resetAt > now ? current : { count: 0, resetAt: now + windowMs };
    counter.count += 1;
    counters.set(client, counter);

    if (counter.count <= max) return next();

    const retryAfterSeconds = Math.ceil((counter.resetAt - now) / 1000);
    sendProblem(res, new Problem(
      429,
      'Trop de requêtes',
      `Limite de ${max} requêtes par ${Math.round(windowMs / 1000)} secondes atteinte. Réessayez dans ${retryAfterSeconds} secondes.`,
      { 'Retry-After': String(retryAfterSeconds) },
    ));
  };
}

module.exports = { createRateLimiter };
