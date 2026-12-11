import { countForHost, hostFromUrl, noteFromSelection, sanitizeNotes } from './lib/model.js';

// 角标只看当前标签页的域名。右键「存为备忘」把选中文字写进本机，不上传，也不保存浏览记录。

let cachedNotes = null;

async function notes() {
  if (!cachedNotes) {
    const data = await chrome.storage.local.get({ notes: [] });
    cachedNotes = sanitizeNotes(data.notes);
  }
  return cachedNotes;
}

function badgeText(count) {
  if (!count) return '';
  return count > 99 ? '99+' : String(count);
}

async function updateTab(tab) {
  if (!tab?.id) return;
  const list = await notes();
  const host = hostFromUrl(tab.url || tab.pendingUrl || '');
  const count = countForHost(list, host);
  await chrome.action.setBadgeText({ tabId: tab.id, text: badgeText(count) });
}

async function updateAllTabs() {
  const tabs = await chrome.tabs.query({});
  await Promise.all(tabs.map((tab) => updateTab(tab)));
}

function setupBadge() {
  chrome.action.setBadgeBackgroundColor({ color: '#007AFF' });
  chrome.action.setBadgeTextColor?.({ color: '#FFFFFF' });
}

function installMenu() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'save-selection',
      title: '存为备忘',
      contexts: ['selection'],
      documentUrlPatterns: ['http://*/*', 'https://*/*'],
    });
  });
}

chrome.runtime.onInstalled.addListener(() => {
  setupBadge();
  installMenu();
  updateAllTabs();
});

chrome.runtime.onStartup.addListener(() => {
  setupBadge();
  updateAllTabs();
});

chrome.tabs.onActivated.addListener(({ tabId }) => {
  chrome.tabs.get(tabId).then(updateTab).catch(() => {});
});

chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
  if (!info.url && info.status !== 'complete') return;
  updateTab(tab?.id ? tab : { id: tabId }).catch(() => {});
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes.notes) return;
  cachedNotes = sanitizeNotes(changes.notes.newValue || []);
  updateAllTabs().catch(() => {});
});

let saveChain = Promise.resolve();

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== 'save-selection') return;
  const note = noteFromSelection(info.selectionText, info.pageUrl || tab?.url || '', Date.now(), tab?.title || '');
  if (!note) return;
  saveChain = saveChain.catch(() => {}).then(async () => {
    const data = await chrome.storage.local.get({ notes: [] });
    const list = sanitizeNotes(data.notes);
    cachedNotes = [...list, note];
    await chrome.storage.local.set({ notes: cachedNotes });
    if (tab?.id) await updateTab(tab);
  });
});
