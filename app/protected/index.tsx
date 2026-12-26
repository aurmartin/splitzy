import { Card } from "@/components/card";
import { FAB } from "@/components/fab";
import { HeaderActions } from "@/components/header-actions";
import { Screen } from "@/components/screen";
import { useSnackBar } from "@/components/snack-bar";
import { useSystem } from "@/components/system-provider";
import { Text } from "@/components/text";
import type { Group } from "@/lib/groups";
import { useGroups } from "@/lib/groups";
import { useColors } from "@/lib/theme";
import { Ionicons } from "@expo/vector-icons";
import { Stack, useRouter } from "expo-router";
import React from "react";
import { useTranslation } from "react-i18next";
import { FlatList, Platform } from "react-native";

const GroupListItem = ({ group }: { group: Group }) => {
  const router = useRouter();
  const { t } = useTranslation();
  const colors = useColors();

  const handlePress = React.useCallback(() => {
    router.push(`/protected/groups/${group.id}`);
  }, [group.id, router]);

  return (
    <Card key={group.id} onPress={handlePress}>
      <Text type="title">{group.name}</Text>
      <Text style={{ color: colors.secondaryLabel }}>{group.members.join(", ") || t("groups.noMembers")}</Text>
    </Card>
  );
};

const Groups = React.memo(function Groups() {
  const groups = useGroups();
  const system = useSystem();
  const [refreshing, setRefreshing] = React.useState(false);
  const snackBar = useSnackBar();
  const { t } = useTranslation();

  const renderItem = React.useCallback(({ item }: { item: Group }) => <GroupListItem group={item} />, []);

  const onRefresh = React.useCallback(async () => {
    setRefreshing(true);

    try {
      await system.syncEngine.sync();
    } catch {
      snackBar.show(t("groups.syncError"), "error");
    } finally {
      setRefreshing(false);
    }
  }, [system, snackBar, t]);

  return (
    <FlatList
      testID="groups-flat-list"
      data={groups}
      onRefresh={onRefresh}
      refreshing={refreshing}
      contentContainerStyle={{ gap: 8 }}
      renderItem={renderItem}
      ListEmptyComponent={<Text style={{ textAlign: "center", marginVertical: 64 }}>{t("groups.empty")}</Text>}
      showsVerticalScrollIndicator={false}
    />
  );
});

export default function GroupsScreen() {
  const router = useRouter();
  const colors = useColors();
  const { t } = useTranslation();

  const onAddClick = React.useCallback(() => {
    router.navigate("/protected/groups/new");
  }, [router]);

  return (
    <Screen>
      <HeaderActions
        actions={[
          { label: t("settings.title"), icon: "settings", onPress: () => router.navigate("/protected/settings") },
        ]}
      />
      <Groups />

      {Platform.OS === "ios" ? (
        <Stack.Toolbar placement="bottom">
          <Stack.Toolbar.Spacer />
          <Stack.Toolbar.Button variant="prominent" tintColor={colors.accent} onPress={onAddClick}>
            {t("groups.newGroup")}
          </Stack.Toolbar.Button>
        </Stack.Toolbar>
      ) : (
        <FAB onPress={onAddClick} accessibilityLabel={t("groups.newGroup")}>
          <Ionicons name="add-outline" size={24} color={colors.onAccent} />
        </FAB>
      )}
    </Screen>
  );
}
