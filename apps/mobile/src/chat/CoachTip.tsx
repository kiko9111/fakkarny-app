import { StyleSheet, View } from "react-native";
import type { Tip } from "@fakkarni/shared";
import { language, t } from "@/i18n";
import { Appear, Button, glass, IconButton, palette, space, Text, ZakiAvatar } from "@/ui";

/** The stronger way to say the last message, under Zaki's reply. "Use it" puts it in the composer. */
export function CoachTip({ tip, onUse, onClose }: { tip: Tip; onUse: () => void; onClose: () => void }) {
  const c = t.lay.chat;
  const [open, close] = language === "en" ? ["“", "”"] : ["«", "»"];
  return (
    <Appear rise={6} ms={180}>
      <View style={styles.card} accessibilityRole="summary">
        <ZakiAvatar size={28} />
        <View style={styles.body}>
          <Text variant="smallStrong" color={palette.primaryInk}>
            {c.coachTitle}
          </Text>
          <Text variant="body">{`${open}${tip.better}${close}`}</Text>
          <Text variant="caption" color={palette.inkSoft}>
            {c.coachWhy[tip.kind]}
          </Text>
          <View style={styles.actions}>
            <Button label={c.coachUse} kind="tonal" size="sm" icon="color-wand" onPress={onUse} />
          </View>
        </View>
        <IconButton name="close" label={t.ui.cancel} onPress={onClose} size={32} />
      </View>
    </Appear>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: "row", alignItems: "flex-start", gap: space.sm, marginHorizontal: space.md, marginBottom: space.xs, padding: space.sm, borderRadius: 18, ...glass },
  body: { flex: 1, gap: 2 },
  actions: { flexDirection: "row", marginTop: space.xs },
});
