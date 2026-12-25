import { CalendarDate } from "@/lib/calendar-date";
import { getMinorUnitAmount } from "@/lib/currency";
import { DisplayableError } from "@/lib/displayable-error";
import { Env } from "@/lib/env";
import { i18n } from "@/lib/i18n";
import type { Receipt } from "@/lib/expenses";
import type { System } from "@/lib/system";
import { Money } from "@/lib/money";
import type { Currency } from "@/lib/money";

type ReceiptResponse = {
  items: {
    description: string;
    price: number;
    humanReadableDescription: string;
  }[];
  currency: string;
  date: string;
  title: string;
};

type ParsedReceipt = {
  receipt: Receipt;
  detectedCurrency: Currency | null;
};

class ServerConnector {
  constructor(private system: System) {}

  private async authHeaders() {
    const session = await this.system.supabaseConnector.getSession();
    const accessToken = session.data.session?.access_token;

    if (!accessToken) {
      throw new Error("No access token");
    }

    return { Authorization: `Bearer ${accessToken}` };
  }

  async post(path: string, body: unknown) {
    const authHeaders = await this.authHeaders();
    const headers = {
      ...authHeaders,
      "Content-Type": "application/json",
    };

    const url = `${Env.SERVER_URL}${path}`;

    const response = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });

    if (response.status === 429) {
      throw new DisplayableError(i18n.t("expense.scanLimitTitle"), i18n.t("expense.scanLimitMessage"));
    }

    if (!response.ok) {
      throw new Error(`Failed to post ${path}: ${response.status} - ${response.statusText}`);
    }

    return response.json();
  }

  async parseReceipt(file: string, currency: Currency): Promise<ParsedReceipt> {
    const body = { file, language: i18n.language };
    const response = (await this.post("/parse-receipt", body)) as ReceiptResponse;

    const items: Receipt["items"] = response.items.map((item) => ({
      description: item.description,
      humanReadableDescription: item.humanReadableDescription,
      price: Money.create({ amount: getMinorUnitAmount(item.price, currency), currency }),
      paid_for: [],
    }));

    const total = items.reduce(
      (acc, item) => {
        return Money.add(acc, item.price);
      },
      Money.create({ amount: 0, currency }),
    );

    return {
      receipt: {
        items,
        total,
        date: CalendarDate.toDate(CalendarDate.parse(response.date) ?? CalendarDate.today()),
        title: response.title,
      },
      detectedCurrency: Money.isCurrency(response.currency) ? response.currency : null,
    };
  }
}

export { ServerConnector };
