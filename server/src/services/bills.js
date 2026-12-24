import mongoose from 'mongoose';
import Bill from '../models/Bill.js';
import Transaction from '../models/Transaction.js';
import { HttpError } from '../middleware/errors.js';
import { dropIfOwnerGone } from './ownerCheck.js';
import { checkRoom } from './recordLimit.js';
import { addTransaction, toCents } from './transactions.js';
import { FREQUENCIES, nextDueDate } from './recurrence.js';

const notFound = () => new HttpError(404, 'Bill not found');

// Today as a plain UTC day, same as how transaction dates are stored.
const today = () => new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00Z');

function checkName(value) {
  const name = typeof value === 'string' ? value.trim() : '';
  if (name.length === 0 || name.length > 50) {
    throw new HttpError(400, 'name is required (max 50 characters)');
  }
  return name;
}

function checkAmount(value) {
  const cents = toCents(value);
  if (cents === null) {
    throw new HttpError(400, 'amount must be a positive number with at most 2 decimals (e.g. 45.00)');
  }
  return cents;
}

function checkDueDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new HttpError(400, 'dueDate must be a valid date (YYYY-MM-DD)');
  }
  const date = new Date(value + 'T00:00:00Z');
  // catches things like 2026-02-30, which JS silently turns into Mar 2
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new HttpError(400, 'dueDate must be a valid date (YYYY-MM-DD)');
  }
  return date;
}

function checkFrequency(value) {
  if (!FREQUENCIES.includes(value)) {
    throw new HttpError(400, "frequency must be 'weekly', 'biweekly' or 'monthly'");
  }
  return value;
}

// Same rule as transactions: letters, digits and dashes
const REQUEST_ID = /^[A-Za-z0-9-]{8,64}$/;

// Adds overdue (true when the due date is before today) to a bill's JSON.
function toJson(bill) {
  const json = bill.toJSON();
  json.overdue = bill.dueDate < today();
  return json;
}

async function findBill(userId, id) {
  if (!mongoose.isValidObjectId(id)) throw notFound();
  const bill = await Bill.findOne({ _id: id, userId });
  if (!bill) throw notFound();
  return bill;
}

// Soonest due first. Returns { overdue: [...], upcoming: [...] } so the page can
// show them as two lists (AC2).
export async function listBills(userId) {
  const bills = await Bill.find({ userId }).sort({ dueDate: 1 });
  const overdue = [];
  const upcoming = [];
  for (const bill of bills) {
    const json = toJson(bill);
    if (json.overdue) overdue.push(json);
    else upcoming.push(json);
  }
  return { overdue, upcoming };
}

export async function createBill(userId, body) {
  const input = body ?? {};
  const dueDate = checkDueDate(input.dueDate);
  const fields = {
    name: checkName(input.name),
    amountCents: checkAmount(input.amount),
    dueDate,
    dueDay: dueDate.getUTCDate(),
    frequency: checkFrequency(input.frequency),
  };
  await checkRoom(Bill, userId);
  const bill = await Bill.create({ userId, ...fields });
  await dropIfOwnerGone(Bill, bill);
  return toJson(bill);
}

// Only the fields that were sent get checked and changed.
export async function updateBill(userId, id, body) {
  const input = body ?? {};
  const bill = await findBill(userId, id);

  if (input.name !== undefined) bill.name = checkName(input.name);
  if (input.amount !== undefined) bill.amountCents = checkAmount(input.amount);
  if (input.dueDate !== undefined) bill.dueDate = checkDueDate(input.dueDate);
  if (input.frequency !== undefined) bill.frequency = checkFrequency(input.frequency);
  // A new due date or a switch to monthly starts counting from the current due date.
  if (input.dueDate !== undefined || input.frequency !== undefined) bill.dueDay = bill.dueDate.getUTCDate();

  await bill.save();
  return toJson(bill);
}

export async function deleteBill(userId, id) {
  const bill = await findBill(userId, id);
  await bill.deleteOne();
}

// Mark a bill paid (AC3): write an expense transaction for today, then move the
// due date forward one cycle.
//
// The client sends a requestId (like transactions do). If a transaction with that
// id already exists, the bill was already paid by this same click, so we return
// what we have instead of charging it again. Covers the double-click risk on T30.
export async function payBill(userId, id, body) {
  const bill = await findBill(userId, id);
  const { requestId } = body ?? {};

  if (requestId !== undefined) {
    if (typeof requestId !== 'string' || !REQUEST_ID.test(requestId)) {
      throw new HttpError(400, 'requestId must be 8 to 64 letters, digits, or dashes');
    }
    const existing = await Transaction.findOne({ userId, requestId });
    if (existing) return { bill: toJson(bill), transaction: existing.toJSON(), created: false };
  }

  let transaction;
  try {
    transaction = await addTransaction({
      userId,
      requestId,
      amountCents: bill.amountCents,
      type: 'expense',
      category: 'Bills',
      date: today(),
      note: bill.name,
    });
  } catch (err) {
    // two copies of the same click got here at once; the unique index stopped the second one
    if (err.code === 11000) {
      const existing = await Transaction.findOne({ userId, requestId });
      return { bill: toJson(bill), transaction: existing.toJSON(), created: false };
    }
    throw err;
  }

  bill.lastPaidDate = today();
  // Bills saved before dueDay existed fall back to their current due day.
  bill.dueDate = nextDueDate(bill.dueDate, bill.frequency, bill.dueDay ?? bill.dueDate.getUTCDate());
  // Weekly and biweekly bills move to a new day of the month each time; keep dueDay
  // in step so a later switch to monthly starts from the right day.
  if (bill.frequency !== 'monthly') bill.dueDay = bill.dueDate.getUTCDate();
  await bill.save();

  return { bill: toJson(bill), transaction: transaction.toJSON(), created: true };
}
