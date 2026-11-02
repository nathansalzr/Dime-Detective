import mongoose from 'mongoose';
import Goal from '../models/Goal.js';
import { HttpError } from '../middleware/errors.js';

function toCents(amount) {
  if (typeof amount !== 'string' && typeof amount !== 'number') return null;
  const text = String(amount).trim();
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;
  const [whole, fraction = ''] = text.split('.');
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return cents > 0 && Number.isSafeInteger(cents) ? cents : null;
}

function toDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return date.toJSON()?.slice(0, 10) === value ? date : null;
}

function cleanGoal(body = {}) {
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name || name.length > 80) throw new HttpError(400, 'name is required (max 80 characters)');
  const targetCents = toCents(body.targetAmount);
  if (targetCents === null) throw new HttpError(400, 'targetAmount must be a positive number with at most 2 decimals (e.g. 500.00)');
  const deadline = toDate(body.deadline);
  if (!deadline) throw new HttpError(400, 'deadline must be a valid date (YYYY-MM-DD)');
  return { name, targetCents, deadline };
}

const notFound = () => new HttpError(404, 'Goal not found');

export async function createGoal(userId, body) {
  return Goal.create({ userId, ...cleanGoal(body) });
}

export function listGoals(userId) {
  return Goal.find({ userId }).sort({ deadline: 1, createdAt: -1 });
}

export async function addContribution(userId, id, body = {}) {
  if (!mongoose.isValidObjectId(id)) throw notFound();
  const amountCents = toCents(body.amount);
  if (amountCents === null) throw new HttpError(400, 'amount must be a positive number with at most 2 decimals (e.g. 25.00)');
  const date = body.date === undefined ? new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`) : toDate(body.date);
  if (!date) throw new HttpError(400, 'date must be a valid date (YYYY-MM-DD)');

  const goal = await Goal.findOneAndUpdate(
    { _id: id, userId },
    { $inc: { savedCents: amountCents }, $push: { contributions: { amountCents, date } } },
    { returnDocument: 'after', runValidators: true },
  );
  if (!goal) throw notFound();
  return goal;
}