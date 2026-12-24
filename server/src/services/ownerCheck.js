import User from '../models/User.js';
import { HttpError } from '../middleware/errors.js';

// Call after adding a record. The account may have been deleted while the request was
// running, and then nobody could ever see or remove the record, so it goes too.
// This misses nothing: if the user is still there now, the deletion's last round is yet to come.
export async function dropIfOwnerGone(Model, record) {
  if (await User.exists({ _id: record.userId })) return;
  await Model.deleteOne(record._id ? { _id: record._id } : record);
  throw new HttpError(401, 'Not logged in');
}
