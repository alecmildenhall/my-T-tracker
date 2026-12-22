// src/utils/keepData.ts
//
// Asks the browser not to clear this app's data on its own when the phone runs
// low on space. It does NOT survive deleting the app or clearing website data;
// only a backup does. Nothing is shown either way: there is nothing for the
// person to do about a no. (README, "Ask the browser to keep the data".)

/** Partial because both are missing in older browsers and off HTTPS. */
type Keeper = Partial<Pick<StorageManager, "persist" | "persisted">>;

export async function askToKeepData(
  storage: Keeper | undefined = navigator.storage,
): Promise<void> {
  try {
    // Checked first because Firefox puts the request to the person, and one
    // that was already granted should not be asked again.
    if (await storage?.persisted?.()) return;
    await storage?.persist?.();
  } catch {
    // Refused. The data is no worse off than before asking.
  }
}
