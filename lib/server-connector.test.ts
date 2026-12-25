import { createReceiptSplit } from "@/components/split-input/receipt-split";
import { computeBalance } from "@/lib/balance";
import { CalendarDate } from "@/lib/calendar-date";
import { DisplayableError } from "@/lib/displayable-error";
import { Money } from "@/lib/money";
import type { Currency } from "@/lib/money";
import { buildExpense, buildGroup } from "@/test/factories";
import { system } from "@/test/system-setup";

const { ServerConnector } = jest.requireActual<typeof import("@/lib/server-connector")>("@/lib/server-connector");

// The connector mock stubs parseReceipt on the prototype.
beforeAll(() => {
  jest.mocked(ServerConnector.prototype.parseReceipt).mockRestore();
});

const receiptResponse = (currency: string) => ({
  items: [
    { description: "PIZZA", humanReadableDescription: "Pizza", price: 12.5 },
    { description: "BIERE", humanReadableDescription: "Bière", price: 4.3 },
  ],
  currency,
  date: "2026-11-07",
  title: "Restaurant",
});

const parseReceipt = (response: object, currency: Currency) => {
  const connector = new ServerConnector(system);
  jest.spyOn(connector, "post").mockResolvedValue(response);
  return connector.parseReceipt("base64", currency);
};

describe("ServerConnector.parseReceipt", () => {
  it("prices the items in the given currency", async () => {
    const { receipt } = await parseReceipt(receiptResponse("USD"), "USD");

    expect(receipt.items.map((item) => item.price)).toEqual([
      Money.create({ amount: 1250, currency: "USD" }),
      Money.create({ amount: 430, currency: "USD" }),
    ]);
    expect(receipt.total).toEqual(Money.create({ amount: 1680, currency: "USD" }));
  });

  it("prices the items in the currency's minor units", async () => {
    const response = {
      ...receiptResponse("JPY"),
      items: [{ description: "RAMEN", humanReadableDescription: "Ramen", price: 1500 }],
    };
    const { receipt } = await parseReceipt(response, "JPY");

    expect(receipt.total).toEqual({ amount: 1500, currency: "JPY", precision: 0 });
  });

  it("reads the date of the receipt", async () => {
    const { receipt } = await parseReceipt(receiptResponse("EUR"), "EUR");

    expect(receipt.date).toEqual(new Date(2026, 10, 7));
  });

  it("dates the receipt today when its date is unreadable", async () => {
    const { receipt } = await parseReceipt({ ...receiptResponse("EUR"), date: "" }, "EUR");

    expect(receipt.date).toEqual(CalendarDate.toDate(CalendarDate.today()));
  });

  it("reports the currency read on the receipt without converting the prices", async () => {
    const { receipt, detectedCurrency } = await parseReceipt(receiptResponse("GBP"), "EUR");

    expect(detectedCurrency).toBe("GBP");
    expect(receipt.total.currency).toEqual("EUR");
    expect(receipt.items.map((item) => item.price.currency)).toEqual(["EUR", "EUR"]);
  });

  it("reports no currency when it can't read one", async () => {
    expect((await parseReceipt(receiptResponse("$"), "EUR")).detectedCurrency).toBeNull();
  });

  it("gives a split that a balance in the group's currency accepts", async () => {
    const group = buildGroup({ currency: "USD", members: ["Alice", "Bob"] });
    const { receipt } = await parseReceipt(receiptResponse("USD"), group.currency);
    receipt.items[0].paid_for = ["Alice"];
    receipt.items[1].paid_for = ["Bob"];

    const expense = buildExpense(group, {
      payerName: "Alice",
      splitExpense: createReceiptSplit(receipt, group.members),
      receipt,
    });

    expect(computeBalance(group, [expense])).toEqual({
      Alice: Money.create({ amount: 430, currency: "USD" }),
      Bob: Money.create({ amount: -430, currency: "USD" }),
    });
  });
});

describe("ServerConnector.post", () => {
  let fetchSpy: jest.SpyInstance;

  beforeEach(() => {
    fetchSpy = jest.spyOn(globalThis, "fetch");
  });

  afterEach(() => fetchSpy.mockRestore());

  it("explains that the daily scan limit is reached", async () => {
    fetchSpy.mockResolvedValueOnce({ ok: false, status: 429 });

    await expect(new ServerConnector(system).post("/parse-receipt", {})).rejects.toEqual(
      new DisplayableError(
        "Scan limit reached",
        "You can scan more receipts tomorrow. In the meantime, enter the expense by hand.",
      ),
    );
  });
});
