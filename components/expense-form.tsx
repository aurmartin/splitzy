import { alertInForeground } from "@/components/alert-in-foreground";
import { Button } from "@/components/button";
import { AmountInput } from "@/components/amount-input";
import { confirmReceiptSharing } from "@/components/confirm-receipt-sharing";
import { DateInput } from "@/components/date-input";
import { SplitInput, changeTotal, changeType, createReceiptSplit, createSplit } from "@/components/split-input";
import { useSystem } from "@/components/system-provider";
import { Text } from "@/components/text";
import { TextInput } from "@/components/text-input";
import type { Expense, Receipt, Split } from "@/lib/expenses";
import { CalendarDate } from "@/lib/calendar-date";
import { DisplayableError } from "@/lib/displayable-error";
import type { Group } from "@/lib/groups";
import { useMe } from "@/lib/groups";
import { Money } from "@/lib/money";
import * as ImagePicker from "expo-image-picker";
import * as Sentry from "@sentry/react-native";
import { Stack } from "expo-router";
import React from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, ScrollView, View } from "react-native";
import type { TextInputInstance } from "react-native";
import { ChipList } from "./chip-list";
import { useSnackBar } from "./snack-bar";
import { Label } from "./label";
import { HeaderActions } from "./header-actions";
import type { HeaderAction } from "./header-actions";
import { useActionSheet } from "@expo/react-native-action-sheet";
import { useColors } from "@/lib/theme";

const ReceiptLoader = () => {
  const { t } = useTranslation();
  const colors = useColors();

  return (
    <View
      style={{
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        minHeight: "100%",
        padding: 16,
      }}
    >
      <View>
        <ActivityIndicator size="large" color={colors.secondaryLabel} style={{ marginBottom: 16 }} />
        <Text>{t("expense.processingReceipt")}</Text>
      </View>
    </View>
  );
};

type ExpenseFormFields = {
  title: Expense["title"];
  payerName: Expense["payerName"];
  splitExpense: Expense["splitExpense"];
  date: Expense["date"];
  receipt: Expense["receipt"];
};

const ExpenseForm = (props: {
  group: Group;
  expense?: Expense;
  onSubmit: (fields: ExpenseFormFields) => void;
  onDelete?: () => void;
  scanOnMount?: boolean;
}) => {
  const { group, expense, onSubmit, onDelete, scanOnMount } = props;

  const system = useSystem();
  const me = useMe(group.id);
  const snackBar = useSnackBar();
  const { showActionSheetWithOptions } = useActionSheet();
  const { t } = useTranslation();

  const amountInputRef = React.useRef<TextInputInstance>(null);

  const [title, setTitle] = React.useState(expense?.title ?? "");
  const [date, setDate] = React.useState(expense?.date ?? CalendarDate.today);

  const [payerName, setPayerName] = React.useState(expense?.payerName ?? me);

  const [total, setTotal] = React.useState(
    expense?.splitExpense.total ?? Money.create({ amount: 0, currency: group.currency }),
  );
  const [split, setSplit] = React.useState<Split>(expense?.splitExpense ?? createSplit("equal", total, group.members));

  const [receipt, setReceipt] = React.useState<Receipt | null>(expense?.receipt ?? null);
  const [receiptLoading, setReceiptLoading] = React.useState(false);

  const handleTypeChange = (type: Split["type"]) => {
    setSplit((split) => changeType(split, type));
  };

  const handleTotalChange = (total: Money) => {
    setTotal(total);
    setSplit((split) =>
      split.type === "receipt" ? createSplit("equal", total, split.members) : changeTotal(split, total),
    );
  };

  const handleSubmit = () => {
    const fields = {
      title,
      payerName,
      splitExpense: split,
      date,
      receipt,
    };

    onSubmit(fields);
  };

  const showReceiptActionSheet = async () => {
    showActionSheetWithOptions(
      {
        options: [t("expense.takePhoto"), t("expense.choosePhoto"), t("common.cancel")],
        cancelButtonIndex: 2,
      },
      async (index) => {
        if (index === 0) {
          await pickReceipt(openCamera);
        } else if (index === 1) {
          await pickReceipt(openMediaLibrary);
        }
      },
    );
  };

  const openCameraOrMediaLibrary = () =>
    openCamera().catch((error: unknown) => {
      console.warn("Camera unavailable, opening the photo library", error);
      return openMediaLibrary();
    });

  const pickReceipt = async (open: () => Promise<ImagePicker.ImagePickerResult | null>) => {
    if (!(await confirmReceiptSharing(system))) {
      return;
    }

    try {
      const result = await open();
      if (result) await processReceiptImage(result);
    } catch (error) {
      Sentry.captureException(error);
      console.error("Receipt picking error", error);
      snackBar.show(t("expense.receiptError"), "error");
    }
  };

  const openCamera = async (): Promise<ImagePicker.ImagePickerResult | null> => {
    const permission = await ImagePicker.getCameraPermissionsAsync();

    if (!permission.granted) {
      const request = await ImagePicker.requestCameraPermissionsAsync();

      if (!request.granted) {
        snackBar.show(t("expense.cameraDenied"), "error");
        return null;
      }
    }

    return await ImagePicker.launchCameraAsync({
      allowsEditing: true,
      base64: true,
    });
  };

  const openMediaLibrary = async (): Promise<ImagePicker.ImagePickerResult | null> => {
    const permission = await ImagePicker.getMediaLibraryPermissionsAsync();

    if (!permission.granted) {
      const request = await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!request.granted) {
        snackBar.show(t("expense.photosDenied"), "error");
        return null;
      }
    }

    return await ImagePicker.launchImageLibraryAsync({
      base64: true,
    });
  };

  const processReceiptImage = async (result: ImagePicker.ImagePickerResult) => {
    if (result.canceled) return;

    const imageBase64 = result.assets?.[0]?.base64;

    if (!imageBase64) return;

    try {
      setReceiptLoading(true);

      const { receipt, detectedCurrency } = await system.serverConnector.parseReceipt(imageBase64, group.currency);

      setReceiptLoading(false);
      setReceipt(receipt);
      setTitle(receipt.title);
      setTotal(receipt.total);
      setDate(CalendarDate.fromDate(receipt.date));
      setSplit(createReceiptSplit(receipt, group.members));

      if (detectedCurrency && detectedCurrency !== group.currency) {
        alertInForeground(
          t("expense.receiptCurrencyTitle"),
          t("expense.receiptCurrencyMessage", { receiptCurrency: detectedCurrency, groupCurrency: group.currency }),
        );
      }
    } catch (error) {
      setReceiptLoading(false);

      if (error instanceof DisplayableError) {
        alertInForeground(error.title, error.message);
        return;
      }

      if (error instanceof Error) {
        console.error(error.stack);
      } else {
        console.error(error);
      }

      snackBar.show(t("expense.receiptError"), "error");
    }
  };

  const initialized = React.useRef(false);
  React.useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;

    if (!scanOnMount) {
      amountInputRef.current?.focus();
      return;
    }

    void pickReceipt(openCameraOrMediaLibrary);
  });

  const headerTitle = <Stack.Title>{expense ? t("expense.editTitle") : t("expense.createTitle")}</Stack.Title>;

  if (receiptLoading) {
    return (
      <>
        {headerTitle}
        <ReceiptLoader />
      </>
    );
  }

  const headerActions: HeaderAction[] = [
    ...(expense && onDelete
      ? [{ menu: [{ label: t("common.delete"), icon: "delete" as const, destructive: true, onPress: onDelete }] }]
      : []),
    { label: t("common.save"), icon: "save", onPress: handleSubmit },
  ];

  return (
    <>
      {headerTitle}
      <HeaderActions actions={headerActions} />

      <ScrollView
        showsVerticalScrollIndicator={false}
        alwaysBounceVertical={false}
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
      >
        <View style={{ flex: 1, gap: 16 }}>
          <AmountInput
            ref={amountInputRef}
            accessibilityLabel={t("expense.amountLabel")}
            value={total}
            onChange={handleTotalChange}
          />

          <View style={{ gap: 1 }}>
            <TextInput
              label={t("expense.titleLabel")}
              value={title}
              onChangeText={setTitle}
              style={{ borderBottomLeftRadius: 0, borderBottomRightRadius: 0 }}
            />

            <DateInput
              label={t("expense.dateLabel")}
              value={date}
              onChange={setDate}
              style={{ borderTopLeftRadius: 0, borderTopRightRadius: 0 }}
            />
          </View>

          <Button type="secondary" icon="camera-outline" onPress={showReceiptActionSheet}>
            {t("expense.scanReceipt")}
          </Button>

          <View>
            <Label>{t("expense.paidBy")}</Label>
            <ChipList
              value={payerName}
              onChange={setPayerName}
              items={group.members.map((member) => ({
                label: member,
                value: member,
              }))}
            />
          </View>

          <View>
            <SplitInput value={split} onChange={setSplit} onTypeChange={handleTypeChange} />
          </View>
        </View>
      </ScrollView>
    </>
  );
};

export { ExpenseForm, type ExpenseFormFields };
