import { Money } from "@/lib/money";
import { ExpenseService, useExpenses } from "@/lib/expenses";
import type { Expense } from "@/lib/expenses";
import type { Group } from "@/lib/groups";

export type Balance = Record<string, Money>;

export type Reimbursement = {
  from: string;
  to: string;
  amount: Money;
};

export function computeBalance(group: Group, expenses: Expense[]): Balance {
  const zero = Money.create({ amount: 0, currency: group.currency });
  const balance: Balance = Object.fromEntries(group.members.map((member) => [member, zero]));

  // An expense can name someone another device removed from the group.
  const credit = (name: string, amount: Money) => {
    balance[name] = Money.add(balance[name] ?? zero, amount);
  };

  expenses.forEach((expense) => {
    credit(expense.payerName, expense.splitExpense.total);

    Object.entries(ExpenseService.getAmounts(expense)).forEach(([name, amount]) => {
      credit(name, Money.negate(amount));
    });
  });

  return balance;
}

export const useBalance = (group: Group): Balance => {
  const expenses = useExpenses(group.id);
  return computeBalance(group, expenses);
};

export function computeOptimalReimbursements(balance: Balance): Reimbursement[] {
  const reimbursements: Reimbursement[] = [];
  const members = Object.keys(balance);

  // Create a copy of the balance object
  const workingBalance = members.reduce((acc, member) => {
    acc[member] = balance[member];
    return acc;
  }, {} as Balance);

  // Continue while there are non-zero balances
  while (members.some((member) => !Money.isZero(workingBalance[member]))) {
    // Find the person who owes the most (most negative balance)
    const maxDebtor = members.reduce((a, b) => (Money.lessThan(workingBalance[a], workingBalance[b]) ? a : b));

    // Find the person who is owed the most (most positive balance)
    const maxCreditor = members.reduce((a, b) => (Money.greaterThan(workingBalance[a], workingBalance[b]) ? a : b));

    // Calculate the reimbursement amount (minimum of absolute values)
    const debtorAmount = Money.negate(workingBalance[maxDebtor]); // Make positive
    const creditorAmount = workingBalance[maxCreditor];
    const amount = Money.lessThan(debtorAmount, creditorAmount) ? debtorAmount : creditorAmount;

    // The balances don't add up to zero: nobody is left to pay or to be paid
    if (amount.amount <= 0) {
      break;
    }

    // Update the balances
    workingBalance[maxDebtor] = Money.add(workingBalance[maxDebtor], amount);
    workingBalance[maxCreditor] = Money.subtract(workingBalance[maxCreditor], amount);

    // Record the reimbursement
    reimbursements.push({
      from: maxDebtor,
      to: maxCreditor,
      amount,
    });
  }

  return reimbursements;
}
