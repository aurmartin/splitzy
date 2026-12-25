import { expensesTable } from "@/lib/db/schema";
import { ExpenseService } from "@/lib/expenses";
import { ExpensesRepository, encodeExpense } from "@/lib/expenses/repository";
import type { System } from "@/lib/system";
import { system } from "@/test/system-setup";
import {
  buildAmountSplit,
  buildEqualSplit,
  buildExpense,
  buildGroup,
  buildPercentageSplit,
  buildReceipt,
  createExpense,
  createGroup,
} from "@/test/factories";
import { generateId } from "@/lib/utils";
import { DisplayableError } from "@/lib/displayable-error";
import { eq } from "drizzle-orm";

const group = buildGroup();

const getExpensesByGroupId = (system: System, groupId: string) => {
  return system.db.select().from(expensesTable).where(eq(expensesTable.groupId, groupId)).all();
};

describe("insertExpense", () => {
  it("should create and insert a valid expense", async () => {
    // Create test expense params
    const expenseParams = {
      groupId: generateId(),
      title: "Test Expense",
      payerName: "Test User",
      splitExpense: buildPercentageSplit(group, { Alice: 50, Bob: 50 }),
      date: "2026-01-01",
      receipt: null,
    };

    // Call the function
    await ExpenseService.insertExpense(system, expenseParams);

    // Verify the expense was added to the database
    const expenses = getExpensesByGroupId(system, expenseParams.groupId);

    expect(expenses).toHaveLength(1);
    expect(expenses[0].title).toEqual(expenseParams.title);
    expect(expenses[0].payerName).toEqual(expenseParams.payerName);
    expect(expenses[0].date).toEqual("2026-01-01");

    // Verify that an ID was generated
    expect(expenses[0].id).toBeDefined();
    expect(expenses[0].id.length).toBeGreaterThan(0);

    // Verify timestamps were created
    expect(expenses[0].createdAt).toBeDefined();
    expect(expenses[0].updatedAt).toBeDefined();
  });

  it("should handle receipt data", async () => {
    // Create test expense with split expense and receipt
    const expenseParams = {
      groupId: generateId(),
      title: "Complex Expense",
      payerName: "Alice",
      splitExpense: buildPercentageSplit(group, { Alice: 50, Bob: 50 }),
      date: "2026-01-01",
      receipt: buildReceipt(group),
    };

    // Call the function
    await ExpenseService.insertExpense(system, expenseParams);

    // Verify the expense was added to the database
    const expenses = getExpensesByGroupId(system, expenseParams.groupId);
    expect(expenses).toHaveLength(1);

    // Parse the JSON data
    const receipt = JSON.parse(expenses[0].receipt as string);

    // Verify receipt data
    expect(receipt.title).toEqual("Restaurant bill");
    expect(receipt.total.amount).toEqual(3000);
    expect(receipt.items).toHaveLength(2);
    expect(receipt.items[0].description).toEqual("Main course");
    expect(receipt.items[1].description).toEqual("Dessert");
  });

  it("should throw ValidationError for invalid expense params", async () => {
    // Empty title
    const invalidTitleGroupId = generateId();
    const invalidTitleParams = {
      groupId: invalidTitleGroupId,
      title: "",
      payerName: "Test User",
      splitExpense: buildPercentageSplit(group, { Alice: 50, Bob: 50 }),
      date: "2026-01-01",
      receipt: null,
    };

    await expect(ExpenseService.insertExpense(system, invalidTitleParams)).rejects.toThrow(DisplayableError);
    await expect(ExpenseService.insertExpense(system, invalidTitleParams)).rejects.toThrow(/title/);

    // Empty payer name
    const invalidPayerGroupId = generateId();
    const invalidPayerParams = {
      groupId: invalidPayerGroupId,
      title: "Test Expense",
      payerName: "",
      splitExpense: buildPercentageSplit(group, { Alice: 50, Bob: 50 }),
      date: "2026-01-01",
      receipt: null,
    };

    await expect(ExpenseService.insertExpense(system, invalidPayerParams)).rejects.toThrow(DisplayableError);
    await expect(ExpenseService.insertExpense(system, invalidPayerParams)).rejects.toThrow(/member/);

    // Verify no expenses were added with these groupIds
    const titleExpenses = getExpensesByGroupId(system, invalidTitleGroupId);
    expect(titleExpenses).toHaveLength(0);

    const payerExpenses = getExpensesByGroupId(system, invalidPayerGroupId);
    expect(payerExpenses).toHaveLength(0);
  });

  it("refuses percentages that are all zero", async () => {
    await expect(
      ExpenseService.insertExpense(system, {
        groupId: group.id,
        title: "Dinner",
        payerName: "Alice",
        splitExpense: buildPercentageSplit(group, { Alice: 0, Bob: 0 }),
        date: "2026-01-01",
        receipt: null,
      }),
    ).rejects.toThrow("At least one percentage must be greater than 0");
  });

  it("refuses a receipt with an item nobody pays for", async () => {
    const receipt = buildReceipt(group);
    receipt.items[1].paid_for = [];

    await expect(
      ExpenseService.insertExpense(system, {
        groupId: group.id,
        title: "Dinner",
        payerName: "Alice",
        splitExpense: { type: "receipt", total: receipt.total, members: group.members, receipt },
        date: "2026-01-01",
        receipt,
      }),
    ).rejects.toThrow("The amounts don't add up to the total");
  });
});

describe("updateExpense", () => {
  it("should update the date and keep the creation timestamp", async () => {
    const expense = buildExpense(group, { date: "2026-01-01" });
    await ExpensesRepository.insertExpense(system, expense);

    await ExpenseService.updateExpense(system, expense, {
      title: expense.title,
      payerName: expense.payerName,
      splitExpense: expense.splitExpense,
      date: "2025-12-24",
      receipt: null,
    });

    const updated = ExpensesRepository.getExpenseOrThrow(system, expense.id);
    expect(updated.date).toEqual("2025-12-24");
    expect(updated.createdAt).toEqual(expense.createdAt);
  });

  it("doesn't bring back an expense another member deleted", async () => {
    const localGroup = createGroup(system);
    const expense = createExpense(system, localGroup);
    const deletedAt = "2026-02-01T00:00:00.000Z";
    jest.mocked(system.supabaseConnector.update).mockRejectedValueOnce(new Error("Network request failed"));
    jest.mocked(system.supabaseConnector.pullChanges).mockResolvedValueOnce({
      data: { cursor: "1", systemIdentifier: "1", groups: [], expenses: [{ ...encodeExpense(expense), deletedAt }] },
      error: null,
    });

    await ExpenseService.updateExpense(system, expense, { ...expense, title: "Edited offline" });
    await system.syncEngine.sync();

    expect(getExpensesByGroupId(system, localGroup.id)).toEqual([
      expect.objectContaining({ title: "Edited offline", deletedAt }),
    ]);
  });

  it("explains why the params are invalid", async () => {
    const expense = buildExpense(group);
    await ExpensesRepository.insertExpense(system, expense);

    await expect(ExpenseService.updateExpense(system, expense, { ...expense, title: "" })).rejects.toMatchObject({
      title: "Invalid title",
      message: "Please enter a title",
    });
  });
});

describe("deleteExpense", () => {
  it("should delete an expense", async () => {
    const testExpense = buildExpense(group);
    await ExpensesRepository.insertExpense(system, testExpense);

    await ExpenseService.deleteExpense(system, testExpense.id);

    expect(ExpensesRepository.getGroupExpenses(system, testExpense.groupId)).toHaveLength(0);
    expect(getExpensesByGroupId(system, testExpense.groupId)).toHaveLength(1);
  });
});

describe("getAmounts", () => {
  it("should compute all amounts when given an amount split with missing amounts", () => {
    const splitExpense = buildAmountSplit(group, { Alice: 250 }, 1000);

    const expense = buildExpense(group, { splitExpense });
    const amounts = ExpenseService.getAmounts(expense);

    expect(amounts.Alice.amount).toEqual(250);
    expect(amounts.Bob.amount).toEqual(750);
  });

  it("should compute all amounts when given a percentage split", () => {
    const splitExpense = buildPercentageSplit(group, { Alice: 50, Bob: 50 }, 1000);

    const expense = buildExpense(group, { splitExpense });
    const amounts = ExpenseService.getAmounts(expense);

    expect(amounts.Alice.amount).toEqual(500);
    expect(amounts.Bob.amount).toEqual(500);
  });

  it("should compute all amounts when given an equal split", () => {
    const splitExpense = buildEqualSplit(group, 1000);

    const expense = buildExpense(group, { splitExpense });
    const amounts = ExpenseService.getAmounts(expense);

    expect(amounts.Alice.amount).toEqual(500);
    expect(amounts.Bob.amount).toEqual(500);
  });
});
