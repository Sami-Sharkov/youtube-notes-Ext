// Everything about notes: their shape, how they're stored, validation and formatting.
// Used by the content script, the popup and the options page.
import { browser } from 'wxt/browser';

export interface Note {
  id: string;
  time: number; // seconds from the start of the video
  text: string;
  createdAt: number; // Date.now()
}

export interface VideoNotes {
  videoId: string;
  title: string;
  notes: Note[]; // always sorted by time
  updatedAt: number;
}

export const MAX_NOTE_LENGTH = 1000;

// Each video is saved under its own key in storage.local, e.g. "video:dQw4w9WgXcQ".
// One key per video = we only read/write the video we need, not everything.
const KEY_PREFIX = 'video:';

export function storageKey(videoId: string): string {
  return KEY_PREFIX + videoId;
}

// YouTube video IDs are always 11 characters: letters, digits, "-" and "_".
export function isValidVideoId(id: unknown): id is string {
  return typeof id === 'string' && /^[A-Za-z0-9_-]{11}$/.test(id);
}

// ---------- Reading / writing ----------

export async function getVideo(videoId: string): Promise<VideoNotes | null> {
  const key = storageKey(videoId);
  const data = await browser.storage.local.get(key);
  return (data[key] as VideoNotes | undefined) ?? null;
}

export async function getAllVideos(): Promise<VideoNotes[]> {
  const data = await browser.storage.local.get(null); // null = everything
  return Object.entries(data)
    .filter(([key]) => key.startsWith(KEY_PREFIX))
    .map(([, value]) => value as VideoNotes)
    .sort((a, b) => b.updatedAt - a.updatedAt); // most recent first
}

export async function saveVideo(video: VideoNotes): Promise<void> {
  const key = storageKey(video.videoId);
  // No notes left -> remove the video completely instead of keeping an empty entry.
  if (video.notes.length === 0) {
    await browser.storage.local.remove(key);
    return;
  }
  video.notes.sort((a, b) => a.time - b.time);
  video.updatedAt = Date.now();
  await browser.storage.local.set({ [key]: video });
}

export async function deleteVideo(videoId: string): Promise<void> {
  await browser.storage.local.remove(storageKey(videoId));
}

export async function deleteAllVideos(): Promise<void> {
  const videos = await getAllVideos();
  await browser.storage.local.remove(videos.map((v) => storageKey(v.videoId)));
}

// ---------- Note operations ----------

// Returns an error message, or null if the text is OK.
export function validateNoteText(text: string): string | null {
  if (text.trim() === '') return 'The note is empty.';
  if (text.length > MAX_NOTE_LENGTH) return `The note is too long (max ${MAX_NOTE_LENGTH} characters).`;
  return null;
}

export async function addNote(videoId: string, title: string, time: number, text: string): Promise<void> {
  const error = validateNoteText(text);
  if (error) throw new Error(error);
  if (!Number.isFinite(time) || time < 0) throw new Error('Invalid video time.');

  const video = (await getVideo(videoId)) ?? { videoId, title, notes: [], updatedAt: 0 };
  video.title = title || video.title; // keep the title up to date
  video.notes.push({ id: crypto.randomUUID(), time, text: text.trim(), createdAt: Date.now() });
  await saveVideo(video);
}

export async function updateNote(videoId: string, noteId: string, text: string): Promise<void> {
  const error = validateNoteText(text);
  if (error) throw new Error(error);

  const video = await getVideo(videoId);
  const note = video?.notes.find((n) => n.id === noteId);
  if (!video || !note) throw new Error('This note no longer exists.');
  note.text = text.trim();
  await saveVideo(video);
}

export async function deleteNote(videoId: string, noteId: string): Promise<void> {
  const video = await getVideo(videoId);
  if (!video) return;
  video.notes = video.notes.filter((n) => n.id !== noteId);
  await saveVideo(video);
}

// ---------- Formatting ----------

// 83 -> "1:23", 3723 -> "1:02:03"
export function formatTime(seconds: number): string {
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

export function videoUrl(videoId: string, time?: number): string {
  const url = `https://www.youtube.com/watch?v=${videoId}`;
  return time === undefined ? url : `${url}&t=${Math.floor(time)}s`;
}

export function toMarkdown(videos: VideoNotes[]): string {
  return videos
    .map((video) => {
      const lines = video.notes.map((n) => `- [${formatTime(n.time)}](${videoUrl(video.videoId, n.time)}) ${n.text.replace(/\n/g, ' ')}`);
      return `## ${video.title}\n${videoUrl(video.videoId)}\n\n${lines.join('\n')}`;
    })
    .join('\n\n');
}

// ---------- Backup import validation ----------
// Data from a file can be anything, so we check every field before trusting it.

function isValidNote(n: any): n is Note {
  return (
    n !== null &&
    typeof n === 'object' &&
    typeof n.id === 'string' &&
    Number.isFinite(n.time) &&
    n.time >= 0 &&
    typeof n.text === 'string' &&
    validateNoteText(n.text) === null
  );
}

export function isValidVideoNotes(v: any): v is VideoNotes {
  return (
    v !== null &&
    typeof v === 'object' &&
    isValidVideoId(v.videoId) &&
    typeof v.title === 'string' &&
    Array.isArray(v.notes) &&
    v.notes.every(isValidNote)
  );
}
