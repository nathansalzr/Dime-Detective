import * as feedback from '../services/caseFiles/feedback.js';
import { getFindings } from '../services/caseFiles/index.js';
import { getInsights } from '../services/insights/index.js';

// requireAuth runs first, so req.session.userId is always the logged-in user.
export async function list(req, res) {
  res.json(await getInsights(req.session.userId, req.query));
}

export async function findings(req, res) {
  res.json(await getFindings(req.session.userId, req.query));
}

export async function saveFeedback(req, res) {
  res.json(await feedback.saveFeedback(req.session.userId, req.body));
}

export async function removeFeedback(req, res) {
  res.json(await feedback.removeFeedback(req.session.userId, req.params.findingId));
}

export async function clearFeedback(req, res) {
  await feedback.clearFeedback(req.session.userId);
  res.status(204).end();
}
