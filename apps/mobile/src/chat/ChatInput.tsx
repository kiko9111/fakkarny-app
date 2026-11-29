import { forwardRef, type ComponentRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { ActivityIndicator, Keyboard, Platform, StyleSheet, TextInput, View } from "react-native";
import { language, t } from "@/i18n";
import { confirm, glass, fonts, IconButton, notify, palette, radius, shadow, space, textStart } from "@/ui";
import { voiceAvailable } from "@/brain/native";
import { sizeLabel } from "@/brain/catalog";
import { startDownload } from "@/brain/downloads";
import { PlusMenu } from "./PlusMenu";
import { withStarter } from "./plus";
import { micPermission, startListening, stopListening, voiceModel, voiceReady } from "@/voice/engine";

export interface ChatInputHandle {
  /** Puts the "Remind me" starter in the box (unless something is typed) and brings the keyboard. */
  startReminder: () => void;
  /** Puts these words in the box (replacing what is there) and brings the keyboard. */
  fill: (text: string) => void;
}

// A text box will not take focus while the sheet's window is still leaving.
export const AFTER_SHEET_MS = Platform.OS === "web" ? 50 : 350;

/**
 * The composer, with the "+" that starts any job on its leading side (chat/PlusMenu.tsx).
 * Voice typing (Android builds from 2026-11-25): the mic writes what you say into the box, on the phone, and you read it before sending. Audio is never saved or sent (CLAUDE.md).
 */
export const ChatInput = forwardRef<ChatInputHandle, { onSend: (text: string) => void }>(function ChatInput({ onSend }, ref) {
  const [text, setText] = useState("");
  const [plus, setPlus] = useState(false);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const wait = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (wait.current && clearTimeout(wait.current)), []);
  // While the tab bar shows, its raised Zaki button reaches above the bar: the composer keeps clear of it.
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const subs = [Keyboard.addListener("keyboardDidShow", () => setTyping(true)), Keyboard.addListener("keyboardDidHide", () => setTyping(false))];
    return () => subs.forEach((sub) => sub.remove());
  }, []);
  const startReminder = useCallback(() => {
    setText((old) => withStarter(old, t.lay.chat.remindStarter));
    input.current?.focus();
  }, []);
  const fill = useCallback((words: string) => {
    setText(words);
    input.current?.focus();
  }, []);
  useImperativeHandle(ref, () => ({ startReminder, fill }), [startReminder, fill]);
  const openPlus = () => {
    // The keyboard goes first: under a sheet it would leave the list scrolled for a keyboard that is gone.
    Keyboard.dismiss();
    setPlus(true);
  };
  const [voice, setVoice] = useState<"idle" | "listening" | "working">("idle");
  const showMic = voiceAvailable();

  const mic = async () => {
    if (voice === "working") return;
    if (voice === "listening") {
      setVoice("working");
      try {
        const said = await stopListening(language === "en" ? "en" : "ar");
        if (said) setText((old) => (old.trim() ? `${old.trimEnd()} ${said}` : said));
        else notify(t.voice.nothing, "info");
      } catch {
        notify(t.voice.failed, "error");
      } finally {
        setVoice("idle");
      }
      return;
    }
    if (!voiceReady()) {
      const m = voiceModel();
      confirm(t.voice.needModel.replace("{size}", sizeLabel(m.bytes)), t.brain.download.replace("{size}", sizeLabel(m.bytes)), () => {
        notify(t.brain.downloading.replace("{pct}", "0"), "info");
        startDownload(m.id, m.url, m.bytes).catch(() => notify(t.brain.failed, "error"));
      });
      return;
    }
    if (!(await micPermission())) return notify(t.voice.denied, "error");
    try {
      await startListening();
      setVoice("listening");
    } catch {
      notify(t.voice.failed, "error");
    }
  };
  const canSend = text.trim().length > 0;
  const submit = () => {
    if (!canSend) return;
    onSend(text);
    setText("");
  };

  return (
    <View style={[styles.bar, !typing && styles.clear]}>
      <View style={styles.plus}>
        <IconButton name="add" label={t.lay.chat.plus} onPress={openPlus} color={palette.primaryInk} size={44} />
      </View>
      <View style={styles.field}>
        <TextInput
          ref={input}
          style={styles.input}
          value={text}
          onChangeText={setText}
          placeholder={voice === "listening" ? t.voice.listening : voice === "working" ? t.voice.working : t.chat.placeholder}
          placeholderTextColor={palette.inkFaint}
          multiline
          maxLength={4000}
          textAlign={textStart}
          accessibilityLabel={t.chat.placeholder}
          // The browser draws a text box two rows tall unless told; the phone sizes it to its text.
          {...(Platform.OS === "web" ? { rows: 1 } : null)}
          // The browser preview: Enter sends, Shift+Enter makes a new line.
          onKeyPress={
            Platform.OS === "web"
              ? (e) => {
                  const ev = e.nativeEvent as unknown as { key: string; shiftKey?: boolean };
                  if (ev.key === "Enter" && !ev.shiftKey) {
                    (e as unknown as { preventDefault: () => void }).preventDefault();
                    submit();
                  }
                }
              : undefined
          }
        />
        {showMic ? (
          voice === "working" ? (
            <View style={styles.spinner}>
              <ActivityIndicator color={palette.primary} />
            </View>
          ) : (
            <IconButton name={voice === "listening" ? "stop" : "mic-outline"} label={voice === "listening" ? t.voice.stop : t.voice.start} onPress={() => void mic()} color={voice === "listening" ? palette.onPrimary : palette.inkSoft} bg={voice === "listening" ? palette.danger : undefined} size={40} />
          )
        ) : null}
        <IconButton name="arrow-up" label={t.chat.send} onPress={submit} disabled={!canSend} color={palette.onPrimary} bg={canSend ? palette.primary : palette.lineStrong} size={40} />
      </View>
      <PlusMenu
        visible={plus}
        onClose={() => setPlus(false)}
        onRemind={() => {
          wait.current = setTimeout(startReminder, AFTER_SHEET_MS);
        }}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  spinner: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  // The "+" leads (left in English, right in Arabic) and stays at the bottom while the box grows.
  bar: { flexDirection: "row", alignItems: "flex-end", gap: space.xs, paddingHorizontal: space.sm, paddingTop: space.xs, paddingBottom: space.md, backgroundColor: "transparent" },
  /** The raised tab button stands about 26dp above the tab bar. */
  clear: { paddingBottom: 30 },
  // Lifted to the middle of a one-line box (the box is 40 + its padding and edge).
  plus: { marginBottom: 5 },
  field: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "flex-end", gap: space.sm, ...glass, backgroundColor: palette.surfaceStrong, borderRadius: radius.xl, paddingStart: space.lg, paddingEnd: space.xs + 2, paddingVertical: space.xs + 2 },
  // `textAlign` in the style too: the browser ignores the prop, and an empty box then starts on the wrong side in Arabic.
  input: { flex: 1, minHeight: 40, maxHeight: 140, paddingTop: 9, paddingBottom: 9, fontSize: 16, lineHeight: 22, fontFamily: fonts.body, color: palette.ink, textAlign: textStart, outlineStyle: "none" } as object,
});
