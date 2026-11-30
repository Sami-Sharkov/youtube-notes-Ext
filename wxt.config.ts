import { defineConfig } from 'wxt';

// WXT generates manifest.json from this config + the files in entrypoints/.
// See: https://wxt.dev/guide/essentials/config/manifest
export default defineConfig({
  // We import everything explicitly, so it's always clear where code comes from.
  imports: false,

  manifest: ({ browser }) => ({
    name: 'YouTube Timestamp Notes',
    description: 'Take notes pinned to moments in YouTube videos.',

    // The ONLY permission we need: saving notes and settings.
    // Access to youtube.com comes from the content script "matches" pattern.
    permissions: ['storage'],

    // Keyboard shortcut -> handled in background.ts
    commands: {
      'add-note': {
        suggested_key: { default: 'Alt+N' },
        description: 'Add a note at the current moment of the video',
      },
    },

    // Firefox needs a fixed add-on ID for storage.sync to work.
    ...(browser === 'firefox' && {
      browser_specific_settings: {
        gecko: { id: 'yt-timestamp-notes@example.com' },
      },
    }),
  }),
});
