import { ListGroup } from "@/components/list-group";
import { Screen } from "@/components/screen";
import { Text } from "@/components/text";
import type { Group } from "@/lib/groups";
import React from "react";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, View } from "react-native";

const SetMe = ({ group, onSelect }: { group: Group; onSelect: (member: string) => void }) => {
  const { t } = useTranslation();

  return (
    <Screen style={{ paddingBottom: 0 }}>
      <ScrollView showsVerticalScrollIndicator={false} alwaysBounceVertical={false}>
        <View style={{ marginBottom: 16 }}>
          <Text type="title" style={{ marginBottom: 8 }}>
            {t("setMe.welcome", { name: group.name })}
          </Text>
          <Text>{t("setMe.prompt")}</Text>
        </View>

        <ListGroup>
          {group.members.map((member) => (
            <Pressable key={member} accessibilityRole="button" onPress={() => onSelect(member)}>
              <Text>{member}</Text>
            </Pressable>
          ))}
        </ListGroup>
      </ScrollView>
    </Screen>
  );
};

export { SetMe };
