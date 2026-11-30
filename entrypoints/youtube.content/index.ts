// Content script: runs INSIDE youtube.com pages, so it can read and change the page.
// It adds the notes panel under the video and the yellow markers on the progress bar.
import './style.css';
import { browser } from 'wxt/browser';
import { defineContentScript } from 'wxt/utils/define-content-script';
import { el } from '@/utils/dom';
import type { Message, SeekResponse } from '@/utils/messages';
import {
  addNote,
  deleteNote,
  formatTime,
  getVideo,
  isValidVideoId,
  MAX_NOTE_LENGTH,
  storageKey,
  updateNote,
  type Note,
  type VideoNotes,
} from '@/utils/notes';
import { DEFAULT_SETTINGS, loadSettings, type Settings } from '@/utils/settings';

export default defineContentScript({
  matches: ['*://www.youtube.com/*'],

  main(ctx) {
    // ---------- State ----------
    let videoId: string | null = null; // the video that is open right now
    let current: VideoNotes | null = null; // its notes
    let settings: Settings = DEFAULT_SETTINGS;
    let draftTime: number | null = null; // time captured when the user started writing a note
    let resumeAfterNote = false; // did WE pause the video? then we play it again afterwards
    let activeNoteId: string | null = null; // note highlighted as "now playing"
    let markersKey = ''; // what the markers currently show (to avoid redrawing every tick)

    // ---------- The panel (built once, re-attached when YouTube rebuilds its page) ----------
    const countLabel = el('span', { className: 'ytn-count' });
    const textarea = el('textarea', {
      className: 'ytn-input',
      rows: 2,
      maxLength: MAX_NOTE_LENGTH,
      placeholder: 'Write a note…   Enter = save · Shift+Enter = new line · Esc = cancel',
    });
    const errorLabel = el('span', { className: 'ytn-error' });
    const addButton = el('button', { className: 'ytn-add', type: 'button' });
    const list = el('ul', { className: 'ytn-list' });
    const panel = el('section', { className: 'ytn-panel' }, [
      el('div', { className: 'ytn-header' }, [el('strong', {}, ['📝 Timestamp Notes']), countLabel]),
      textarea,
      el('div', { className: 'ytn-row' }, [errorLabel, addButton]),
      list,
    ]);

    // ---------- Reading the YouTube page ----------
    function getPlayer(): HTMLVideoElement | null {
      return document.querySelector<HTMLVideoElement>('#movie_player video') ?? document.querySelector('video');
    }

    function getVideoIdFromUrl(): string | null {
      if (location.pathname !== '/watch') return null;
      const id = new URLSearchParams(location.search).get('v');
      return isValidVideoId(id) ? id : null;
    }

    function getTitle(): string {
      const h1 = document.querySelector('ytd-watch-metadata h1')?.textContent?.trim();
      return h1 || document.title.replace(/ - YouTube$/, '') || 'Untitled video';
    }

    // The time a new note would get right now.
    function noteTimeNow(): number {
      const player = getPlayer();
      return Math.max(0, (player?.currentTime ?? 0) - settings.rewindSeconds);
    }

    function seek(time: number) {
      const player = getPlayer();
      if (player) player.currentTime = time;
    }

    // ---------- Writing a new note ----------
    function startNote() {
      const player = getPlayer();
      if (!videoId || !player) return;

      if (draftTime === null) {
        draftTime = noteTimeNow();
        if (settings.pauseWhileTyping && !player.paused) {
          player.pause();
          resumeAfterNote = true;
        }
      }
      textarea.focus();
      updateAddButton();
    }

    // Called after saving or cancelling.
    function finishNote() {
      draftTime = null;
      textarea.value = '';
      errorLabel.textContent = '';
      textarea.blur();
      if (resumeAfterNote) {
        resumeAfterNote = false;
        getPlayer()?.play();
      }
      updateAddButton();
    }

    async function saveNote() {
      if (!videoId) return;
      try {
        await addNote(videoId, getTitle(), draftTime ?? noteTimeNow(), textarea.value);
        finishNote(); // the list re-renders by itself (see storage.onChanged below)
      } catch (error) {
        errorLabel.textContent = (error as Error).message;
        textarea.focus();
      }
    }

    textarea.addEventListener('focus', startNote);
    textarea.addEventListener('blur', () => {
      if (textarea.value.trim() === '') finishNote(); // clicked away without writing -> cancel
    });
    textarea.addEventListener('keydown', (e) => {
      e.stopPropagation(); // stop YouTube's own shortcuts (k, j, f, space…) while typing
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        saveNote();
      }
      if (e.key === 'Escape') finishNote();
    });
    addButton.addEventListener('click', () => {
      if (textarea.value.trim() === '') startNote();
      else saveNote();
    });

    // ---------- Editing / deleting existing notes ----------
    function editNote(li: HTMLLIElement, note: Note) {
      const input = el('textarea', { className: 'ytn-input', value: note.text, rows: 2, maxLength: MAX_NOTE_LENGTH });
      input.addEventListener('keydown', async (e) => {
        e.stopPropagation();
        if (e.key === 'Escape') render(); // cancel = just draw the list again
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          try {
            await updateNote(videoId!, note.id, input.value);
          } catch (error) {
            errorLabel.textContent = (error as Error).message;
          }
        }
      });
      li.querySelector('.ytn-text')?.replaceWith(input);
      input.focus();
    }

    async function removeNote(note: Note) {
      if (!confirm(`Delete the note at ${formatTime(note.time)}?`)) return;
      try {
        await deleteNote(videoId!, note.id);
      } catch (error) {
        errorLabel.textContent = (error as Error).message;
      }
    }

    // ---------- Drawing ----------
    function renderNote(note: Note): HTMLLIElement {
      const li: HTMLLIElement = el('li', { className: 'ytn-note' }, [
        el('button', {
          className: 'ytn-time',
          type: 'button',
          title: 'Jump to this moment',
          textContent: formatTime(note.time),
          onclick: () => seek(note.time),
        }),
        el('span', { className: 'ytn-text', textContent: note.text }),
        el('button', { className: 'ytn-icon', type: 'button', title: 'Edit', textContent: '✏️', onclick: () => editNote(li, note) }),
        el('button', { className: 'ytn-icon', type: 'button', title: 'Delete', textContent: '🗑️', onclick: () => removeNote(note) }),
      ]);
      li.dataset.id = note.id;
      return li;
    }

    // Draws the whole list. Called whenever the notes of this video change.
    function render() {
      const notes = current?.notes ?? [];
      countLabel.textContent = notes.length === 1 ? '1 note' : `${notes.length} notes`;
      list.replaceChildren(...notes.map(renderNote));
      if (notes.length === 0) {
        list.append(el('li', { className: 'ytn-empty', textContent: 'No notes yet. Press Alt+N or click "Add note".' }));
      }
      activeNoteId = null;
      markersKey = '';

      // Tell the background script, so it can show the count on the extension icon.
      const message: Message = { type: 'note-count', count: notes.length };
      browser.runtime.sendMessage(message).catch(() => {});
    }

    function updateAddButton() {
      const label = draftTime === null ? 'Add note' : 'Save note';
      addButton.textContent = `${label} at ${formatTime(draftTime ?? noteTimeNow())}`;
    }

    // Highlights the note for the part of the video that is playing now.
    function highlightActiveNote() {
      const player = getPlayer();
      if (!player) return;
      const passed = (current?.notes ?? []).filter((n) => n.time <= player.currentTime);
      const id = passed.at(-1)?.id ?? null; // the last note we already passed
      if (id === activeNoteId) return;
      activeNoteId = id;
      for (const li of list.querySelectorAll<HTMLElement>('.ytn-note')) {
        li.classList.toggle('ytn-active', li.dataset.id === id);
      }
    }

    // Yellow marks on YouTube's progress bar, one per note.
    function updateMarkers() {
      const bar = document.querySelector('#movie_player .ytp-progress-bar');
      const player = getPlayer();
      if (!bar || !player || !Number.isFinite(player.duration) || player.duration <= 0) return;

      let layer = bar.querySelector<HTMLDivElement>('.ytn-markers');
      if (!layer) {
        layer = el('div', { className: 'ytn-markers' });
        bar.append(layer);
        markersKey = '';
      }

      const notes = settings.showMarkers ? (current?.notes ?? []) : [];
      const key = `${player.duration}|${notes.map((n) => n.time).join(',')}`;
      if (key === markersKey) return; // nothing changed
      markersKey = key;

      const duration = player.duration;
      layer.replaceChildren(
        ...notes.map((n) => {
          const marker = el('div', { className: 'ytn-marker' });
          marker.style.left = `${(n.time / duration) * 100}%`;
          return marker;
        }),
      );
    }

    // ---------- Following YouTube navigation ----------
    // YouTube is a "single page app": clicking another video changes the URL
    // WITHOUT reloading the page, so our script keeps running. We simply check
    // the URL twice a second and react when the video ID changes.
    async function onVideoChanged(newId: string | null) {
      videoId = newId;
      current = null;
      draftTime = null;
      resumeAfterNote = false;
      textarea.value = '';
      errorLabel.textContent = '';
      document.querySelector('.ytn-markers')?.remove();
      render();

      if (!newId) {
        panel.remove(); // not a video page (home, search…)
        return;
      }
      const video = await getVideo(newId).catch(() => null);
      if (newId !== videoId) return; // user already moved to another video while we were loading
      current = video;
      render();
    }

    function tick() {
      const id = getVideoIdFromUrl();
      if (id !== videoId) onVideoChanged(id);
      if (!videoId) return;

      // YouTube builds its page slowly and sometimes rebuilds it -> (re)attach our panel.
      if (!panel.isConnected) document.querySelector('ytd-watch-flexy #below')?.prepend(panel);

      updateAddButton();
      highlightActiveNote();
      updateMarkers();
    }

    // ---------- Listening to the rest of the extension ----------
    // Storage is the single source of truth: when notes change ANYWHERE
    // (this tab, another tab, the popup), we redraw from the new value.
    browser.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && videoId && storageKey(videoId) in changes) {
        current = (changes[storageKey(videoId)]?.newValue as VideoNotes | undefined) ?? null;
        render();
      }
      if (area === 'sync' && changes.settings) {
        settings = { ...DEFAULT_SETTINGS, ...(changes.settings.newValue as Partial<Settings>) };
        markersKey = ''; // "show markers" may have changed
      }
    });

    browser.runtime.onMessage.addListener((message: Message, _sender, sendResponse) => {
      if (message.type === 'start-note') startNote();
      if (message.type === 'seek') {
        const ok = message.videoId === videoId;
        if (ok) seek(message.time);
        const response: SeekResponse = { ok };
        sendResponse(response);
      }
    });

    // ---------- Start ----------
    loadSettings()
      .then((s) => (settings = s))
      .catch(() => {});
    ctx.setInterval(tick, 500); // ctx.setInterval stops automatically if the extension is reloaded
    ctx.onInvalidated(() => {
      panel.remove();
      document.querySelector('.ytn-markers')?.remove();
    });
    tick();
  },
});
