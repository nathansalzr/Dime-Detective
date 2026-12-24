import { HttpError } from '../middleware/errors.js';

// Far more than one person needs. Without a limit, one account could fill the database or
// make its own pages, and so the server, slow.
const LIMITS = { Transaction: 10_000, Bill: 200, Goal: 200, Budget: 1_000 };

// Call before adding a record. Requests sent at the same moment can pass together and go a
// few over, which does no harm.
export async function checkRoom(Model, userId) {
  const most = LIMITS[Model.modelName];
  if ((await Model.countDocuments({ userId })) < most) return;
  const kind = `${Model.modelName.toLowerCase()}s`;
  throw new HttpError(400, `You can have up to ${most.toLocaleString('en-US')} ${kind}. Delete some to add more.`);
}
