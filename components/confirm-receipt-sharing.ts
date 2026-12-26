import { confirm } from "@/components/confirm";
import { authStorageTable } from "@/lib/db/schema";
import { i18n } from "@/lib/i18n";
import type { System } from "@/lib/system";
import { eq } from "drizzle-orm";

const receiptSharingKey = "receipt-sharing-accepted";

const acceptReceiptSharing = (system: System) => {
  system.db.insert(authStorageTable).values({ key: receiptSharingKey, value: "true" }).run();
};

const confirmReceiptSharing = async (system: System) => {
  if (system.db.select().from(authStorageTable).where(eq(authStorageTable.key, receiptSharingKey)).get()) {
    return true;
  }

  const accepted = await confirm({
    title: i18n.t("expense.receiptSharingTitle"),
    message: i18n.t("expense.receiptSharingMessage"),
    confirmText: i18n.t("common.continue"),
  });

  if (accepted) {
    acceptReceiptSharing(system);
  }

  return accepted;
};

export { acceptReceiptSharing, confirmReceiptSharing };
