// Background script: runs separately from any web page.
// In Chrome (Manifest V3) this is a service worker that the browser starts when an
// event happens and stops when idle, so we keep NO state in variables here.
import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';
import type { Message } from '@/utils/messages';

export default defineBackground(() => {
  // 1) Keyboard shortcut (Alt+N by default, defined in wxt.config.ts)
  browser.commands.onCommand.addListener(async (command, tab) => {
    if (command !== 'add-note') return;

    const target = tab ?? (await browser.tabs.query({ active: true, currentWindow: true }))[0];
    if (target?.id === undefined) return;

    const message: Message = { type: 'start-note' };
    try {
      await browser.tabs.sendMessage(target.id, message);
    } catch {
      // The tab is not YouTube, so no content script is listening. Nothing to do.
    }
  });

  // 2) The content script tells us how many notes the open video has -> show it on the icon.
  browser.runtime.onMessage.addListener((message: Message, sender) => {
    const tabId = sender.tab?.id;
    if (message.type !== 'note-count' || tabId === undefined) return;

    // Firefox with Manifest V2 calls it "browserAction" instead of "action".
    const action = browser.action ?? (browser as any).browserAction;
    action.setBadgeText({ tabId, text: message.count > 0 ? String(message.count) : '' });
    action.setBadgeBackgroundColor({ tabId, color: '#e53935' });
  });
});
