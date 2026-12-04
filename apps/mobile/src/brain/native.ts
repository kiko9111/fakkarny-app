import { requireOptionalNativeModule } from "expo";
import * as Device from "expo-device";
import { Platform, TurboModuleRegistry } from "react-native";

/**
 * The on-device brain and voice typing need native code that only builds made after 2026-11-25
 * have (llama.rn, whisper.rn, modules/zaki-mic). Older builds still take JavaScript over the air,
 * so everything here checks first and loads the modules lazily: requiring them on a build without
 * them would crash. Android only for now (owner decision 2026-11-25; iPhone later).
 */
const has = (name: string) => {
  try {
    return TurboModuleRegistry.get(name) != null;
  } catch {
    return false;
  }
};

/**
 * llama.rn runs on 64-bit Android only. Phones with a 32-bit Android (many Samsung A-series) get
 * the module in the APK but it refuses to load, so the model would download for nothing.
 */
const is64Bit = () => {
  const archs = Device.supportedCpuArchitectures;
  return archs == null || archs.some((a) => a.includes("64"));
};

export const brainAvailable = Platform.OS === "android" && has("RNLlama") && is64Bit();

/** Voice typing: whisper.rn plus the app's own small mic module (modules/zaki-mic). */
export function voiceAvailable(): boolean {
  return Platform.OS === "android" && has("RNWhisper") && requireOptionalNativeModule("ZakiMic") != null;
}
