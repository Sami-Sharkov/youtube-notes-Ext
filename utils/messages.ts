// All messages sent between the parts of the extension, in one place.
//
//   background  --start-note-->  content script   (keyboard shortcut was pressed)
//   popup       --seek-------->  content script   (user clicked a note in the popup)
//   content     --note-count-->  background       (update the number on the icon badge)

export type Message =
  | { type: 'start-note' }
  | { type: 'seek'; videoId: string; time: number }
  | { type: 'note-count'; count: number };

// The content script answers "seek" with this.
export interface SeekResponse {
  ok: boolean; // false = that tab is not playing this video
}
