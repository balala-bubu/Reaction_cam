import { STORAGE_KEY, mergeSettings } from '../lib/settings.js';

chrome.runtime.onInstalled.addListener(async () => {
  const res = await chrome.storage.local.get(STORAGE_KEY);
  await chrome.storage.local.set({ [STORAGE_KEY]: mergeSettings(res[STORAGE_KEY]) });
});
