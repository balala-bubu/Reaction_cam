import { STORAGE_KEY, mergeSettings } from '../lib/settings.js';

chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  const res = await chrome.storage.local.get(STORAGE_KEY);
  await chrome.storage.local.set({ [STORAGE_KEY]: mergeSettings(res[STORAGE_KEY]) });
  // 第一次安裝（或移除後重裝）：直接打開試鏡頁，新手馬上能玩，重裝的人馬上看得到「找回」（0.23.0）
  if (reason === 'install') chrome.tabs.create({ url: chrome.runtime.getURL('preview.html') });
});
