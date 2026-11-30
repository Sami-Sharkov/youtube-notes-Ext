// Options page: settings, backup export/import, delete everything.
import { browser } from 'wxt/browser';
import { downloadFile } from '@/utils/dom';
import { deleteAllVideos, getAllVideos, getVideo, isValidVideoNotes, saveVideo } from '@/utils/notes';
import { loadSettings, MAX_REWIND, saveSettings } from '@/utils/settings';

const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;

const form = $<HTMLFormElement>('#settings-form');
const rewindInput = $<HTMLInputElement>('#rewind');
const pauseInput = $<HTMLInputElement>('#pause');
const markersInput = $<HTMLInputElement>('#markers');
const settingsStatus = $('#settings-status');
const backupStatus = $('#backup-status');

function showStatus(target: HTMLElement, text: string, isError = false) {
  target.textContent = text;
  target.classList.toggle('error', isError);
}

// ---------- Settings ----------
async function fillForm() {
  const settings = await loadSettings();
  rewindInput.value = String(settings.rewindSeconds);
  pauseInput.checked = settings.pauseWhileTyping;
  markersInput.checked = settings.showMarkers;
}

form.addEventListener('submit', async (e) => {
  e.preventDefault(); // don't reload the page

  const rewind = Number(rewindInput.value);
  if (rewindInput.value.trim() === '' || !Number.isInteger(rewind) || rewind < 0 || rewind > MAX_REWIND) {
    showStatus(settingsStatus, `Seconds must be a whole number from 0 to ${MAX_REWIND}.`, true);
    rewindInput.focus();
    return;
  }

  await saveSettings({
    rewindSeconds: rewind,
    pauseWhileTyping: pauseInput.checked,
    showMarkers: markersInput.checked,
  });
  showStatus(settingsStatus, '✔ Saved');
});

// ---------- Shortcut ----------
browser.commands.getAll().then((commands) => {
  const shortcut = commands.find((c) => c.name === 'add-note')?.shortcut;
  $('#shortcut').textContent = shortcut || 'not set';
});

// ---------- Backup: export ----------
$('#export-json').addEventListener('click', async () => {
  const videos = await getAllVideos();
  if (videos.length === 0) {
    showStatus(backupStatus, 'There are no notes to export.', true);
    return;
  }
  const backup = { app: 'yt-timestamp-notes', version: 1, exportedAt: new Date().toISOString(), videos };
  const date = new Date().toISOString().slice(0, 10);
  downloadFile(`youtube-notes-backup-${date}.json`, JSON.stringify(backup, null, 2), 'application/json');
  showStatus(backupStatus, `✔ Exported ${videos.length} videos.`);
});

// ---------- Backup: import ----------
// The file comes from the user, so we expect anything: not JSON, wrong format, broken notes…
$<HTMLInputElement>('#import-file').addEventListener('change', async (e) => {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = ''; // so choosing the same file again fires "change" again
  if (!file) return;

  if (file.size > 5 * 1024 * 1024) {
    showStatus(backupStatus, 'The file is too big (max 5 MB).', true);
    return;
  }

  let data: any;
  try {
    data = JSON.parse(await file.text());
  } catch {
    showStatus(backupStatus, 'This file is not valid JSON.', true);
    return;
  }
  if (!data || data.app !== 'yt-timestamp-notes' || !Array.isArray(data.videos)) {
    showStatus(backupStatus, 'This is not a Timestamp Notes backup file.', true);
    return;
  }

  let importedNotes = 0;
  let skippedVideos = 0;
  for (const video of data.videos) {
    if (!isValidVideoNotes(video)) {
      skippedVideos++;
      continue;
    }
    // Merge with what we already have; skip notes that already exist (same id).
    const existing = (await getVideo(video.videoId)) ?? { ...video, notes: [] };
    const knownIds = new Set(existing.notes.map((n) => n.id));
    const newNotes = video.notes.filter((n) => !knownIds.has(n.id));
    existing.notes.push(...newNotes);
    importedNotes += newNotes.length;
    await saveVideo(existing);
  }

  const skipped = skippedVideos > 0 ? ` Skipped ${skippedVideos} broken entries.` : '';
  if (importedNotes > 0) showStatus(backupStatus, `✔ Imported ${importedNotes} new notes.${skipped}`);
  else showStatus(backupStatus, `No new notes to import.${skipped}`, skippedVideos > 0);
});

// ---------- Delete everything ----------
$('#delete-all').addEventListener('click', async () => {
  if (!confirm('Delete ALL notes for ALL videos? This cannot be undone.')) return;
  await deleteAllVideos();
  showStatus(backupStatus, '✔ All notes deleted.');
});

fillForm();
