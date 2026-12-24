import mongoose from 'mongoose';
import Transaction from '../models/Transaction.js';
import { HttpError } from '../middleware/errors.js';
import { dropIfOwnerGone } from './ownerCheck.js';
import { checkRoom } from './recordLimit.js';

// parsed from the string because float math gives 1.005 * 100 = 100.49999999999999
export function toCents(amount) {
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

// One rule per field, shared by add (POST) and edit (PATCH) so an edit can never
// store something an add would reject. Each returns the clean value or throws 400.
const FIELDS = {
  amount: (value) => {
    const cents = toCents(value);
    if (cents === null) throw new HttpError(400, 'amount must be a positive number with at most 2 decimals (e.g. 12.50)');
    return ['amountCents', cents];
  },
  type: (value) => {
    if (value !== 'income' && value !== 'expense') throw new HttpError(400, "type must be 'income' or 'expense'");
    return ['type', value];
  },
  category: (value) => {
    const clean = typeof value === 'string' ? value.trim() : '';
    if (clean.length === 0 || clean.length > 50) throw new HttpError(400, 'category is required (max 50 characters)');
    return ['category', clean];
  },
  date: (value) => {
    const day = toDate(value);
    if (!day) throw new HttpError(400, 'date must be a valid date (YYYY-MM-DD)');
    return ['date', day];
  },
  note: (value) => {
    if (typeof value !== 'string' || value.trim().length > 200) throw new HttpError(400, 'note must be text (max 200 characters)');
    return ['note', value.trim()];
  },
};

// Validates the fields present in body. With partial: false (add), every field
// except note is required. With partial: true (edit), only sent fields are checked.
// Unknown fields like userId are ignored, so they can never be written.
function cleanFields(body, { partial }) {
  const input = body ?? {};
  const clean = {};
  for (const [name, check] of Object.entries(FIELDS)) {
    if (input[name] === undefined) {
      if (partial) continue;
      if (name === 'note') {
        clean.note = '';
        continue;
      }
    }
    const [key, value] = check(input[name]);
    clean[key] = value;
  }
  return clean;
}

const notFound = () => new HttpError(404, 'Transaction not found');

// Letters, digits and dashes, e.g. a UUID from crypto.randomUUID()
const REQUEST_ID = /^[A-Za-z0-9-]{8,64}$/;

export async function addTransaction(fields) {
  await checkRoom(Transaction, fields.userId);
  const transaction = await Transaction.create(fields);
  await dropIfOwnerGone(Transaction, transaction);
  return transaction;
}

// Returns { transaction, created }. created is false when this requestId was already
// saved: a slow request that the browser retried, or a double-submit. The first
// result is returned instead of saving a duplicate that would inflate budget totals.
export async function createTransaction(userId, body) {
  const fields = cleanFields(body, { partial: false });
  const { requestId } = body ?? {};

  if (requestId === undefined) {
    return { transaction: await addTransaction({ userId, ...fields }), created: true };
  }
  if (typeof requestId !== 'string' || !REQUEST_ID.test(requestId)) {
    throw new HttpError(400, 'requestId must be 8 to 64 letters, digits, or dashes');
  }

  const existing = await Transaction.findOne({ userId, requestId });
  if (existing) return { transaction: existing, created: false };

  try {
    return { transaction: await addTransaction({ userId, requestId, ...fields }), created: true };
  } catch (err) {
    // Two copies arrived at the same moment: both missed findOne, and the unique
    // index rejected the second insert. Hand back the one that won.
    if (err.code === 11000) {
      return { transaction: await Transaction.findOne({ userId, requestId }), created: false };
    }
    throw err;
  }
}

export function listTransactions(userId) {
  return Transaction.find({ userId }).sort({ date: -1, createdAt: -1 });
}

// US-4: both lookups match the id AND the logged-in user, so another user's
// transaction looks exactly like one that doesn't exist (404, not 403).
export async function updateTransaction(userId, id, body) {
  const changes = cleanFields(body, { partial: true });
  if (Object.keys(changes).length === 0) {
    throw new HttpError(400, 'send at least one field to change: amount, type, category, date, or note');
  }
  // a malformed id would make Mongoose throw a CastError (500); it can't match anything
  if (!mongoose.isValidObjectId(id)) throw notFound();

  const updated = await Transaction.findOneAndUpdate({ _id: id, userId }, { $set: changes }, { returnDocument: 'after', runValidators: true });
  if (!updated) throw notFound();
  return updated;
}

export async function deleteTransaction(userId, id) {
  if (!mongoose.isValidObjectId(id)) throw notFound();
  const deleted = await Transaction.findOneAndDelete({ _id: id, userId });
  if (!deleted) throw notFound();
}
