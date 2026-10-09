import Transaction from '../models/Transaction.js';
import { HttpError } from '../middleware/errors.js';

// parsed from the string because float math gives 1.005 * 100 = 100.49999999999999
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
  const date = new Date(`${value}T00:00:00Z`);
  return date.toJSON()?.slice(0, 10) === value ? date : null;
}

export async function createTransaction(userId, body) {
  const { amount, type, category, date, note = '' } = body ?? {};

  const amountCents = toCents(amount);
  if (amountCents === null) {
    throw new HttpError(400, 'amount must be a positive number with at most 2 decimals (e.g. 12.50)');
  }
  if (type !== 'income' && type !== 'expense') {
    throw new HttpError(400, "type must be 'income' or 'expense'");
  }
  const cleanCategory = typeof category === 'string' ? category.trim() : '';
  if (cleanCategory.length === 0 || cleanCategory.length > 50) {
    throw new HttpError(400, 'category is required (max 50 characters)');
  }
  const day = toDate(date);
  if (!day) {
    throw new HttpError(400, 'date must be a valid date (YYYY-MM-DD)');
  }
  if (typeof note !== 'string' || note.trim().length > 200) {
    throw new HttpError(400, 'note must be text (max 200 characters)');
  }

  return Transaction.create({
    userId,
    amountCents,
    type,
    category: cleanCategory,
    date: day,
    note: note.trim(),
  });
}

export function listTransactions(userId) {
  return Transaction.find({ userId }).sort({ date: -1, createdAt: -1 });
}
