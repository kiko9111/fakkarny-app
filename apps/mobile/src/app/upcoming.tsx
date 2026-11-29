import { useCallback, useLayoutEffect, useState } from "react";
import { describeRule, type Item, type Rotation, type Template } from "@fakkarni/shared";
import { Pressable, StyleSheet, View } from "react-native";
import { router, useNavigation } from "expo-router";
import { listUpcoming } from "@/db/items";
import { language, listComma, t } from "@/i18n";
import { fill } from "@/circles/logic";
import { deleteTemplate, listRotations, listTemplates, peekRotations, peekTemplates, rotationAction } from "@/lib/api";
import { useLive } from "@/lib/live";
import { groupUpcoming } from "@/lib/group";
import { useItems } from "@/lib/useItems";
import { isLatePlan } from "@/today/glance";
import { PlanRow } from "@/today/PlanRow";
import { ask, Icon, IntroPanel, notify, palette, Rows, Screen, SectionHeader, space, Text, useAddSheet } from "@/ui";

/**
 * Plans (FR-12 / F8): every plan, by day, for users who want to look. Requests from other people
 * wait in Today's "Needs you". The friend never sends this as a list unprompted. Each day is one
 * card of rows (design round 2); a ticked plan can be brought back for a moment.
 */
export default function UpcomingScreen() {
  // Plans come from SQLite a moment after the first draw: until then "nothing planned" is not known.
  const [read, setRead] = useState(false);
  const load = useCallback(async () => {
    const rows = await listUpcoming();
    setRead(true);
    return rows;
  }, []);
  const { items, refresh, complete, reopen } = useItems(load);
  // Chores by turns (set up in the chat): whose turn it is, how often; the creator can skip or stop.
  const [turns, setTurns] = useState<Rotation[]>(() => peekRotations() ?? []);
  useLive(useCallback(async () => setTurns(await listRotations()), []));
  const onTurn = (r: Rotation) => () => {
    if (!r.mine) return;
    ask(r.title, undefined, [
      { label: t.lay.today.turnSkip, onPress: () => void rotationAction(r.id, "skip").then(() => setTurns(peekRotations() ?? [])).catch(() => notify(t.daftar.failed, "error")) },
      { label: t.lay.today.turnStop, style: "destructive", onPress: () => void rotationAction(r.id, "stop").then(() => setTurns(peekRotations() ?? [])).catch(() => notify(t.daftar.failed, "error")) },
      { label: t.daftar.no, style: "cancel" },
    ]);
  };
  // Checklists saved in the chat ("اعمل قالب …"); used by saying «استخدم …».
  const [templates, setTemplates] = useState<Template[]>(() => peekTemplates() ?? []);
  useLive(useCallback(async () => setTemplates(await listTemplates()), []));
  const onTemplate = (x: Template) => () =>
    ask(x.name, x.items.join(listComma), [
      { label: t.lay.today.templateDelete, style: "destructive", onPress: () => void deleteTemplate(x.id).then(() => setTemplates(peekTemplates() ?? [])).catch(() => notify(t.daftar.failed, "error")) },
      { label: t.daftar.no, style: "cancel" },
    ]);
  const now = new Date();
  const groups = groupUpcoming(items, now);
  const done = (i: Item) => () => {
    void complete(i.id).catch(() => {});
    notify(t.lay.today.planDone, "ok", { label: t.lay.common.undo, onPress: () => void reopen(i) });
  };
  // This screen sits above the tabs: go back down to the chat (a plain navigate would stack a
  // second copy of the tabs on top), where the composer starts the reminder.
  const remind = () => router.dismissTo({ pathname: "/", params: { compose: "remind" } });
  const add = useAddSheet([{ key: "remind", icon: "notifications-outline", kind: "alarm", label: t.lay.today.addRemind, onPress: remind }]);
  const navigation = useNavigation();
  useLayoutEffect(() => navigation.setOptions({ title: t.lay.common.plans, ...add.header }), [navigation, add.header]);

  return (
    <Screen onRefresh={refresh}>
      {turns.length ? [
        <SectionHeader key="turns" title={t.lay.today.turns} />,
        <Rows key="turns:rows">
          {turns.map((r) => {
            const who = r.people[r.people.length ? r.turn % r.people.length : 0]?.name ?? "";
            const how = r.repeat_rule ? describeRule(r.repeat_rule, language === "en" ? "en" : "ar") : "";
            return (
              <Pressable key={r.id} onPress={onTurn(r)} disabled={!r.mine} accessibilityRole="button" style={styles.turn}>
                <Icon name="sync" size={20} color={palette.inkSoft} />
                <View style={styles.flex}>
                  <Text variant="bodyStrong" numberOfLines={1}>{r.title}</Text>
                  <Text variant="small" color={palette.inkSoft} numberOfLines={1}>{[fill(t.lay.today.turnNow, { name: who }), how].filter(Boolean).join(" · ")}</Text>
                </View>
              </Pressable>
            );
          })}
        </Rows>,
      ] : null}
      {templates.length ? [
        <SectionHeader key="templates" title={t.lay.today.templates} />,
        <Rows key="templates:rows">
          {templates.map((x) => (
            <Pressable key={x.id} onPress={onTemplate(x)} accessibilityRole="button" style={styles.turn}>
              <Icon name="list" size={20} color={palette.inkSoft} />
              <View style={styles.flex}>
                <Text variant="bodyStrong" numberOfLines={1}>{x.name}</Text>
                <Text variant="small" color={palette.inkSoft} numberOfLines={1}>{fill(t.lay.today.templateLine, { n: x.items.length, name: x.name })}</Text>
              </View>
            </Pressable>
          ))}
        </Rows>,
      ] : null}
      {read && groups.length === 0 && !turns.length && !templates.length ? <IntroPanel title={t.lay.today.noPlans} action={t.lay.today.emptyAction} onAction={remind} say={t.lay.today.emptySay} /> : null}
      {groups.map((g) => [
        <SectionHeader key={g.bucket} title={t.upcoming[g.bucket]} />,
        <Rows key={`${g.bucket}:rows`}>
          {g.items.map((i) => (
            <PlanRow key={i.id} item={i} flat late={isLatePlan(i, now)} onDone={done(i)} />
          ))}
        </Rows>,
      ])}
    </Screen>
  );
}

const styles = StyleSheet.create({
  turn: { flexDirection: "row", alignItems: "center", gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.sm, minHeight: 60 },
  flex: { flex: 1, minWidth: 0 },
});
