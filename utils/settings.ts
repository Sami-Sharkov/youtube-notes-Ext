// User settings. Stored in storage.sync, so they follow the user to other
// computers where they are logged into the same browser account.
import { browser } from 'wxt/browser';

export interface Settings {
  rewindSeconds: number; // a new note is placed this many seconds earlier
  pauseWhileTyping: boolean; // pause the video while writing a note
  showMarkers: boolean; // show note markers on the YouTube progress bar
}

export const DEFAULT_SETTINGS: Settings = {
  rewindSeconds: 2,
  pauseWhileTyping: true,
  showMarkers: true,
};

export const MAX_REWIND = 30;

export async function loadSettings(): Promise<Settings> {
  const data = await browser.storage.sync.get('settings');
  // Spread the defaults first, so a missing field (e.g. from an older version) gets a default value.
  return { ...DEFAULT_SETTINGS, ...(data.settings as Partial<Settings> | undefined) };
}

export async function saveSettings(settings: Settings): Promise<void> {
  await browser.storage.sync.set({ settings });
}
