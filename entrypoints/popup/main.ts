// Popup: the window that opens when you click the extension icon.
// Shows ALL saved notes, with search, and lets you jump to any moment.
import { browser } from 'wxt/browser';
import { downloadFile, el } from '@/utils/dom';
import type { Message, SeekResponse } from '@/utils/messages';
import { deleteVideo, formatTime, getAllVideos, toMarkdown, videoUrl, type VideoNotes } from '@/utils/notes';

const searchInput = document.querySelector<HTMLInputElement>('#search')!;
const list = document.querySelector<HTMLElement>('#list')!;
const stats = document.querySelector<HTMLElement>('#stats')!;

let videos: VideoNotes[] = [];
let shortcut = 'Alt+N';

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

async function load() {
  videos = await getAllVideos();
  render();
}

// Search: if the title matches, show all its notes; otherwise only the notes whose text matches.
function filterVideos(query: string): VideoNotes[] {
  const q = query.trim().toLowerCase();
  if (q === '') return videos;
  return videos
    .map((video) => {
      if (video.title.toLowerCase().includes(q)) return video;
      return { ...video, notes: video.notes.filter((n) => n.text.toLowerCase().includes(q)) };
    })
    .filter((video) => video.notes.length > 0);
}

function render() {
  const query = searchInput.value;
  const shown = filterVideos(query);
  const noteCount = videos.reduce((sum, v) => sum + v.notes.length, 0);
  stats.textContent = `${plural(noteCount, 'note')} · ${plural(videos.length, 'video')}`;

  if (videos.length === 0) {
    list.replaceChildren(
      el('p', { className: 'empty' }, [
        'No notes yet.',
        el('br'),
        `Open a YouTube video and press ${shortcut} to add your first note.`,
      ]),
    );
    return;
  }
  if (shown.length === 0) {
    list.replaceChildren(el('p', { className: 'empty', textContent: `Nothing matches "${query}".` }));
    return;
  }
  list.replaceChildren(...shown.map(renderVideo));
}

function renderVideo(video: VideoNotes): HTMLElement {
  return el('section', { className: 'video' }, [
    el('div', { className: 'video-header' }, [
      el('a', {
        className: 'video-title',
        href: videoUrl(video.videoId),
        target: '_blank',
        textContent: video.title,
        title: video.title,
      }),
      el('button', {
        className: 'icon',
        title: 'Delete all notes for this video',
        textContent: '🗑️',
        onclick: async () => {
          if (confirm(`Delete all notes for "${video.title}"?`)) await deleteVideo(video.videoId);
        },
      }),
    ]),
    el(
      'ul',
      {},
      video.notes.map((note) =>
        el('li', { onclick: () => openNote(video.videoId, note.time), title: 'Open at this moment' }, [
          el('span', { className: 'time', textContent: formatTime(note.time) }),
          el('span', { className: 'text', textContent: note.text }),
        ]),
      ),
    ),
  ]);
}

// If the current tab already plays this video -> just seek there.
// Otherwise open the video in a new tab at the right second.
async function openNote(videoId: string, time: number) {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (tab?.id !== undefined) {
    try {
      const message: Message = { type: 'seek', videoId, time };
      const response = (await browser.tabs.sendMessage(tab.id, message)) as SeekResponse | undefined;
      if (response?.ok) {
        window.close();
        return;
      }
    } catch {
      // Not a YouTube tab (no content script there) -> fall through and open a new tab.
    }
  }
  await browser.tabs.create({ url: videoUrl(videoId, time) });
  window.close();
}

// ---------- Events ----------
searchInput.addEventListener('input', render);

document.querySelector('#export-md')!.addEventListener('click', () => {
  const shown = filterVideos(searchInput.value);
  if (shown.length === 0) {
    alert('There are no notes to export.');
    return;
  }
  downloadFile('youtube-notes.md', `# YouTube notes\n\n${toMarkdown(shown)}\n`, 'text/markdown');
});

document.querySelector('#open-options')!.addEventListener('click', () => browser.runtime.openOptionsPage());

// Keep the popup in sync if notes change while it is open.
browser.storage.onChanged.addListener((_changes, area) => {
  if (area === 'local') load();
});

// Show the user's real shortcut (they can change it in the browser settings).
browser.commands.getAll().then((commands) => {
  const command = commands.find((c) => c.name === 'add-note');
  shortcut = command?.shortcut || 'the keyboard shortcut (not set, see Settings)';
  render();
});

load().catch((error) => {
  list.replaceChildren(el('p', { className: 'empty error', textContent: `Could not load notes: ${error.message}` }));
});
