import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import TransactionList from './TransactionList.jsx';

const lunch = { id: '1', amountCents: 1250, type: 'expense', category: 'Food', date: '2026-10-09', note: 'Lunch', createdAt: '2026-10-09T19:00:00.000Z' };
const pay = { id: '2', amountCents: 250000, type: 'income', category: 'Paycheck', date: '2026-10-01', note: '', createdAt: '2026-10-01T08:00:00.000Z' };

describe('TransactionList (US-2)', () => {
  it('shows date, category, note, and dollars; income and expense look different (AC1)', () => {
    render(<TransactionList transactions={[lunch, pay]} loading={false} error="" />);
    const [first, second] = screen.getAllByRole('listitem');

    expect(within(first).getByText('Food')).toBeInTheDocument();
    expect(within(first).getByText('Lunch')).toBeInTheDocument();
    expect(within(first).getByText('Oct 9, 2026')).toBeInTheDocument();
    expect(first).toHaveTextContent('Expense −$12.50');
    expect(first.querySelector('.tx-item__amount--expense')).not.toBeNull();

    expect(second).toHaveTextContent('Income +$2,500.00');
    expect(second.querySelector('.tx-item__amount--income')).not.toBeNull();
  });

  it('keeps the order it is given (the page sorts newest first)', () => {
    render(<TransactionList transactions={[lunch, pay]} loading={false} error="" />);
    const items = screen.getAllByRole('listitem').map((li) => li.textContent);
    expect(items[0]).toContain('Food');
    expect(items[1]).toContain('Paycheck');
  });

  it('shows an empty state when there is no data (AC5)', () => {
    render(<TransactionList transactions={[]} loading={false} error="" />);
    expect(screen.getByText('No transactions yet')).toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('shows loading and error states', () => {
    const { rerender } = render(<TransactionList transactions={[]} loading error="" />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading transactions…');

    rerender(<TransactionList transactions={[]} loading={false} error="Couldn't load" />);
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't load");
    expect(screen.queryByText('No transactions yet')).not.toBeInTheDocument();
  });
});
