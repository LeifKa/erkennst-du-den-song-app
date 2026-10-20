import Constants, { ExecutionEnvironment } from "expo-constants";
import { NativeModules, TurboModuleRegistry } from "react-native";

// Native libraries that are not part of Expo Go: the TCP server (for hosting
// on the phone) and mDNS. In Expo Go their native half is missing and merely
// importing them would crash, so they are only require()d after this check.
// Without them the app still works: host via the PC dev server, join by
// code + address or QR.

export const isExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

function hasNativeModule(name: string): boolean {
  if (isExpoGo) return false;
  try {
    return NativeModules[name] != null || TurboModuleRegistry.get(name) != null;
  } catch {
    return false;
  }
}

export const canHostOnDevice = hasNativeModule("TcpSockets");
export const canDiscover = hasNativeModule("RNZeroconf");

export function loadTcpSockets(): typeof import("react-native-tcp-socket").default {
  // The library overwrites module.exports, so there may be no `.default`.
  const mod = require("react-native-tcp-socket");
  return mod.default ?? mod;
}

export function loadZeroconf(): typeof import("react-native-zeroconf").default {
  return require("react-native-zeroconf").default;
}
