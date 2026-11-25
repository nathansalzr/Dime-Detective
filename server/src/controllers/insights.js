import { getInsights } from '../services/insights/index.js';

// requireAuth runs first, so req.session.userId is always the logged-in user.
export async function list(req, res) {
  res.json(await getInsights(req.session.userId, req.query));
}
