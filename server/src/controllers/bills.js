import * as service from '../services/bills.js';

// requireAuth runs first, so req.session.userId is the logged-in user.
export async function list(req, res) {
  res.json(await service.listBills(req.session.userId));
}

export async function create(req, res) {
  const bill = await service.createBill(req.session.userId, req.body);
  res.status(201).json({ bill });
}

export async function update(req, res) {
  const bill = await service.updateBill(req.session.userId, req.params.id, req.body);
  res.json({ bill });
}

export async function remove(req, res) {
  await service.deleteBill(req.session.userId, req.params.id);
  res.status(204).end();
}

// 201 when a new transaction was written, 200 when this requestId was already paid.
export async function pay(req, res) {
  const { bill, transaction, created } = await service.payBill(req.session.userId, req.params.id, req.body);
  res.status(created ? 201 : 200).json({ bill, transaction });
}
