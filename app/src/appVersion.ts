import * as Updates from "expo-updates";

// Which JS code is running: the bundle built into the APK, or an OTA update
// (EAS Update). Shown in the settings and in host error messages, so it is
// visible on the phone whether a published update has actually arrived.

export function runningVersion(): string {
  if (!Updates.isEnabled) return "Entwicklung (keine OTA-Updates)";
  const when = Updates.createdAt
    ? Updates.createdAt.toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" })
    : "?";
  const what = Updates.isEmbeddedLaunch ? "in der APK eingebaut" : `Update ${Updates.updateId?.slice(0, 8) ?? "?"}`;
  let text = `${what} vom ${when}, Channel ${Updates.channel ?? "?"}`;
  // A new update that crashes on start is rolled back; that would explain an
  // update that "never arrives".
  if (Updates.isEmergencyLaunch) text += `\nNotfallstart: ${Updates.emergencyLaunchReason ?? "unbekannt"}`;
  return text;
}

/**
 * Checks for a newer update, downloads it and restarts the app into it.
 * Returns a message if there is nothing to do (on success the app reloads).
 */
export async function updateNow(): Promise<string> {
  if (!Updates.isEnabled) return "Updates sind in dieser Version nicht aktiv.";
  const check = await Updates.checkForUpdateAsync();
  if (!check.isAvailable) return "Du hast schon die neueste Version.";
  await Updates.fetchUpdateAsync();
  await Updates.reloadAsync();
  return "Neustart…";
}
