import * as service from '../services/reports.js';

// requireAuth runs first, so req.session.userId is always the logged-in user.
export async function summary(req, res) {
  res.json(await service.getSummary(req.session.userId, req.query));
}

export async function trend(req, res) {
  res.json(await service.getTrend(req.session.userId, req.query));
}
