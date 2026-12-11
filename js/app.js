import {
  allTags,
  compareNotes,
  createNote,
  displayTitle,
  extractUrls,
  filterNotes,
  formatFullDate,
  formatTime,
  groupNotes,
  hasContent,
  hostFromUrl,
  mergeNotes,
  monogram,
  monogramColor,
  normalizeHost,
  notesFromPayload,
  notesPayload,
  previewText,
  sameTag,
  sanitizeNotes,
  splitTags,
} from '../lib/model.js';

const params = new URLSearchParams(location.search);
const isExtension = Boolean(globalThis.chrome?.storage?.local);
const prefix = params.get('store') || 'memo';
const preview = !isExtension;

const $ = (id) => document.getElementById(id);
const app = $('app');
const stage = $('stage');
const listScreen = $('listScreen');
const editorScreen = $('editorScreen');
const composeBtn = $('composeBtn');
const panelBtn = $('panelBtn');
const contextLabel = $('contextLabel');
const scopeSite = $('scopeSite');
const scopeAll = $('scopeAll');
const searchInput = $('searchInput');
const searchClear = $('searchClear');
const tagScroller = $('tagScroller');
const listScroll = $('listScroll');
const listContent = $('listContent');
const exportBtn = $('exportBtn');
const importBtn = $('importBtn');
const importFile = $('importFile');
const backBtn = $('backBtn');
const saveState = $('saveState');
const editorScroll = $('editorScroll');
const titleInput = $('titleInput');
const bodyInput = $('bodyInput');
const linkGroup = $('linkGroup');
const hostInput = $('hostInput');
const pinRow = $('pinRow');
const pinSwitch = $('pinSwitch');
const hostHint = $('hostHint');
const useHostBtn = $('useHostBtn');
const tagEditor = $('tagEditor');
const tagInput = $('tagInput');
const deleteBtn = $('deleteBtn');
const metaFoot = $('metaFoot');
const suggest = $('suggest');
const rowMenu = $('rowMenu');
const menuCopy = $('menuCopy');
const menuDelete = $('menuDelete');
const scrim = $('scrim');
const alertTitle = $('alertTitle');
const alertMessage = $('alertMessage');
const alertCancel = $('alertCancel');
const alertConfirm = $('alertConfirm');
const toastEl = $('toast');

const state = {
  notes: [],
  scope: 'site',
  tag: null,
  query: '',
  currentHost: '',
  view: 'list',
  draft: null,
  draftIsNew: false,
  dirty: false,
  saveTimer: 0,
  saveStateTimer: 0,
  toastTimer: 0,
  suggestItems: [],
  suggestIndex: 0,
  suggestMoved: false,
  menuNoteId: null,
  deleteId: null,
};

const storage = {
  async get(defaults) {
    if (isExtension) return chrome.storage.local.get(defaults);
    const out = {};
    for (const [key, fallback] of Object.entries(defaults)) {
      const raw = localStorage.getItem(`${prefix}:${key}`);
      if (raw == null) {
        out[key] = fallback;
        continue;
      }
      try {
        out[key] = JSON.parse(raw);
      } catch {
        out[key] = fallback;
      }
    }
    return out;
  },
  async set(values) {
    if (isExtension) return chrome.storage.local.set(values);
    for (const [key, value] of Object.entries(values)) {
      localStorage.setItem(`${prefix}:${key}`, JSON.stringify(value));
    }
  },
};

let persistChain = Promise.resolve();

function cloneNote(note) {
  return { ...note, tags: [...note.tags] };
}

function persistNotes() {
  const payload = state.notes.map(cloneNote);
  persistChain = persistChain.catch(() => {}).then(() => storage.set({ notes: payload }));
  return persistChain;
}

function toast(message) {
  toastEl.textContent = message;
  toastEl.classList.add('is-on');
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => toastEl.classList.remove('is-on'), 1600);
}

function demoNotes(now = Date.now()) {
  return sanitizeNotes([
    {
      id: 'demo-1',
      title: 'Human Interface 要点',
      body: '清晰、克制、有层次。控件跟手，颜色只用系统色。',
      host: 'developer.apple.com',
      tags: ['设计', '规范'],
      pinned: true,
      createdAt: now - 86400000 * 2,
      updatedAt: now - 120000,
    },
    {
      id: 'demo-2',
      title: 'SF Symbols',
      body: '图标笔画保持一致，和文字基线对齐。',
      host: 'developer.apple.com',
      tags: ['设计'],
      pinned: false,
      createdAt: now - 86400000 * 6,
      updatedAt: now - 7200000,
    },
    {
      id: 'demo-3',
      title: '周报提纲',
      body: '插件按网站归档，标签用来横向筛选。',
      host: 'github.com',
      tags: ['工作'],
      pinned: false,
      createdAt: now - 86400000,
      updatedAt: now - 86400000,
    },
    {
      id: 'demo-4',
      title: '',
      body: '买咖啡豆\n试试浅烘',
      host: '',
      tags: ['生活'],
      pinned: false,
      createdAt: now - 4000000,
      updatedAt: now - 4000000,
    },
  ]);
}

function visibleNotes() {
  return filterNotes(state.notes, {
    scope: state.scope,
    host: state.currentHost,
    tag: state.tag,
    query: state.query,
  });
}

function setView(view) {
  state.view = view;
  const editing = view === 'editor';
  stage.classList.toggle('is-editor', editing);
  listScreen.inert = editing;
  editorScreen.inert = !editing;
  document.documentElement.scrollLeft = 0;
  document.body.scrollLeft = 0;
  if (!editing) hideSuggest();
}

function render() {
  renderToolbar();
  renderTagFilters();
  renderNotes();
  if (state.view === 'editor') updateHostHint();
}

function renderToolbar() {
  scopeSite.setAttribute('aria-selected', String(state.scope === 'site'));
  scopeAll.setAttribute('aria-selected', String(state.scope === 'all'));
  const count = visibleNotes().length;
  contextLabel.textContent = state.scope === 'site'
    ? (state.currentHost ? `${state.currentHost} · ${count} 条` : '此页面不能归类')
    : `全部 · ${count} 条`;
  if (searchInput.value !== state.query) searchInput.value = state.query;
  searchClear.hidden = state.query.length === 0;
}

function renderTagFilters() {
  const scoped = filterNotes(state.notes, {
    scope: state.scope,
    host: state.currentHost,
    tag: null,
    query: '',
  });
  const tags = allTags(scoped);
  if (state.tag && !tags.some((tag) => sameTag(tag, state.tag))) state.tag = null;
  tagScroller.replaceChildren();
  tagScroller.hidden = tags.length === 0;
  for (const tag of tags) {
    const pressed = Boolean(state.tag && sameTag(state.tag, tag));
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'filter-chip';
    button.textContent = tag;
    button.title = tag;
    button.setAttribute('aria-pressed', String(pressed));
    button.addEventListener('click', () => {
      state.tag = pressed ? null : tag;
      render();
    });
    tagScroller.append(button);
  }
  tagScroller.classList.toggle('is-overflowing', tagScroller.scrollWidth > tagScroller.clientWidth + 2);
}

function renderNotes() {
  closeMenu();
  const notes = visibleNotes();
  listContent.replaceChildren();
  if (!notes.length) {
    listContent.append(emptyState());
    return;
  }
  const groups = state.scope === 'all'
    ? groupNotes(notes, state.currentHost)
    : [{ host: state.currentHost, notes: [...notes].sort(compareNotes) }];
  for (const group of groups) {
    if (state.scope === 'all') listContent.append(sectionLabel(group));
    const card = document.createElement('div');
    card.className = 'card';
    card.setAttribute('role', 'list');
    for (const note of group.notes) card.append(noteButton(note));
    listContent.append(card);
  }
}

function sectionLabel(group) {
  const row = document.createElement('div');
  row.className = 'section-label';
  const badge = document.createElement('span');
  badge.className = 'mono';
  badge.textContent = monogram(group.host);
  const color = monogramColor(group.host);
  if (color) badge.style.background = color;
  else badge.classList.add('is-plain');
  const name = document.createElement('span');
  name.className = 'name';
  name.textContent = group.label;
  row.append(badge, name);
  if (group.host && group.host === state.currentHost) {
    const pill = document.createElement('span');
    pill.className = 'current-pill';
    pill.textContent = '当前';
    row.append(pill);
  }
  const count = document.createElement('span');
  count.className = 'count';
  count.textContent = String(group.notes.length);
  row.append(count);
  return row;
}

function pinSvg() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', '12');
  svg.setAttribute('height', '12');
  svg.setAttribute('viewBox', '0 0 12 12');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('fill', 'currentColor');
  path.setAttribute('d', 'M6.2.9c.2 0 .4.2.4.4v1.1h1.7c.3 0 .5.2.5.5v1.5L10.5 6c.2.2.1.6-.2.6H7.3V11L6.5 10.4 5.7 11V6.6H2.7c-.3 0-.4-.4-.2-.6L4.2 4.4V2.9c0-.3.2-.5.5-.5h1.1V1.3c0-.2.2-.4.4-.4Z');
  svg.append(path);
  return svg;
}

function ellipsisSvg() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', '16');
  svg.setAttribute('height', '16');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('aria-hidden', 'true');
  for (const cx of [3.25, 8, 12.75]) {
    const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    dot.setAttribute('cx', String(cx));
    dot.setAttribute('cy', '8');
    dot.setAttribute('r', '1.15');
    dot.setAttribute('fill', 'currentColor');
    svg.append(dot);
  }
  return svg;
}

function noteTags(note) {
  if (!note.tags.length) return null;
  const shown = note.tags.slice(0, 2);
  const rest = note.tags.slice(2);
  const row = document.createElement('div');
  row.className = 'note-tags';
  for (const tag of shown) {
    const chip = document.createElement('span');
    chip.className = 'note-tag';
    chip.textContent = tag;
    chip.title = tag;
    row.append(chip);
  }
  if (rest.length) {
    const more = document.createElement('span');
    more.className = 'note-tag is-more';
    more.textContent = `+${rest.length}`;
    more.title = rest.join('、');
    row.append(more);
  }
  return row;
}

function noteButton(note) {
  const row = document.createElement('div');
  row.className = 'note';
  row.dataset.id = note.id;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'note-main';
  const title = document.createElement('div');
  title.className = 'note-title';
  if (note.pinned) {
    const pin = document.createElement('span');
    pin.className = 'pin';
    pin.append(pinSvg());
    title.append(pin);
  }
  const label = document.createElement('span');
  label.className = 'label';
  label.textContent = displayTitle(note);
  title.append(label);
  button.append(title);
  const preview = previewText(note);
  if (preview) {
    const text = document.createElement('div');
    text.className = 'note-preview';
    text.textContent = preview;
    button.append(text);
  }
  const tags = noteTags(note);
  if (tags) button.append(tags);
  const meta = document.createElement('div');
  meta.className = 'note-meta';
  meta.textContent = formatTime(note.updatedAt);
  button.append(meta);
  button.addEventListener('click', () => openEditor(note, false));
  const more = document.createElement('button');
  more.type = 'button';
  more.className = 'more-btn';
  more.setAttribute('aria-label', '更多');
  more.setAttribute('aria-haspopup', 'menu');
  more.setAttribute('aria-expanded', 'false');
  more.append(ellipsisSvg());
  more.addEventListener('click', () => toggleMenu(note, more));
  row.append(button, more);
  return row;
}

function closeMenu() {
  rowMenu.hidden = true;
  state.menuNoteId = null;
  document.querySelectorAll('.more-btn[aria-expanded="true"]').forEach((button) => {
    button.setAttribute('aria-expanded', 'false');
  });
}

function placeMenu(anchor) {
  const anchorRect = anchor.getBoundingClientRect();
  const appRect = app.getBoundingClientRect();
  rowMenu.hidden = false;
  const width = rowMenu.offsetWidth;
  const height = rowMenu.offsetHeight;
  let left = anchorRect.right - appRect.left - width;
  left = Math.max(8, Math.min(left, appRect.width - width - 8));
  let top = anchorRect.bottom - appRect.top + 4;
  if (top + height > appRect.height - 8) top = Math.max(8, anchorRect.top - appRect.top - height - 4);
  rowMenu.style.left = `${left}px`;
  rowMenu.style.top = `${top}px`;
}

function toggleMenu(note, anchor) {
  if (state.menuNoteId === note.id) {
    closeMenu();
    return;
  }
  closeMenu();
  state.menuNoteId = note.id;
  anchor.setAttribute('aria-expanded', 'true');
  placeMenu(anchor);
}

async function copyNote(note) {
  const text = note.body.trim();
  if (!text) {
    toast('没有可复制的正文');
    return;
  }
  try {
    await navigator.clipboard.writeText(text);
    toast('已复制');
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    const copied = document.execCommand('copy');
    area.remove();
    toast(copied ? '已复制' : '未能复制');
  }
}

function emptyState() {
  const filtered = Boolean(state.query.trim() || state.tag);
  const wrap = document.createElement('div');
  wrap.className = 'empty';
  const glyph = document.createElement('div');
  glyph.className = 'empty-glyph';
  glyph.innerHTML = '<svg width="34" height="34" viewBox="0 0 34 34" fill="none" aria-hidden="true"><rect x="7" y="5" width="20" height="24" rx="3.5" stroke="currentColor" stroke-width="1.6"/><path d="M11 12.5h12M11 17.5h9M11 22.5h6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
  const title = document.createElement('h2');
  const body = document.createElement('p');
  wrap.append(glyph, title, body);
  if (filtered) {
    title.textContent = '没有匹配的备忘';
    body.textContent = '换个词，或清除标签筛选。';
    wrap.append(actionButton('清除筛选', () => {
      state.query = '';
      state.tag = null;
      searchInput.value = '';
      render();
    }));
    return wrap;
  }
  if (state.scope === 'site' && !state.currentHost) {
    title.textContent = '此页面不能归类';
    body.textContent = '新标签页没有网站地址，可以先记在「全部」里。';
  } else if (state.scope === 'site') {
    title.textContent = '这个网站还没有备忘';
    body.textContent = '记下一句只和这里有关的话。';
  } else {
    title.textContent = '还没有备忘';
    body.textContent = '从一句想记住的话开始。';
  }
  wrap.append(actionButton('新建备忘', compose));
  return wrap;
}

function exportNotes() {
  const payload = notesPayload(state.notes);
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const date = new Date(payload.exportedAt);
  const stamp = [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
  link.href = url;
  link.download = `备忘录-${stamp}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  toast('已导出');
}

async function importNotes(file) {
  if (!file) return;
  let incoming;
  try {
    incoming = notesFromPayload(await file.text());
  } catch {
    incoming = null;
  }
  if (!incoming) {
    toast('这个文件不能导入');
    return;
  }
  if (!incoming.length) {
    toast('文件里没有备忘');
    return;
  }
  const merged = mergeNotes(state.notes, incoming);
  if (!merged.added && !merged.updated) {
    toast('这些备忘已经在了');
    return;
  }
  state.notes = merged.notes;
  render();
  try {
    await persistNotes();
  } catch {
    toast('未能存储，请重试');
    return;
  }
  const parts = [];
  if (merged.added) parts.push(`已导入 ${merged.added} 条`);
  if (merged.updated) parts.push(`更新 ${merged.updated} 条`);
  toast(parts.join('，'));
}

function actionButton(text, onClick) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'primary';
  button.textContent = text;
  button.addEventListener('click', onClick);
  return button;
}

function openEditor(note, isNew) {
  state.draft = cloneNote(note);
  state.draftIsNew = isNew;
  state.dirty = false;
  setView('editor');
  fillEditor();
  if (isNew) titleInput.focus({ preventScroll: true });
}

function compose() {
  openEditor(createNote({ host: state.currentHost }), true);
}

function fillEditor() {
  const note = state.draft;
  titleInput.value = note.title;
  bodyInput.value = note.body;
  hostInput.value = note.host;
  pinSwitch.setAttribute('aria-checked', String(note.pinned));
  saveState.textContent = '';
  saveState.classList.remove('is-visible');
  renderChips();
  resizeBody();
  renderLinks();
  updateHostHint();
  metaFoot.textContent = `创建于 ${formatFullDate(note.createdAt)}`;
  hideSuggest();
}

function globeSvg() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', '16');
  svg.setAttribute('height', '16');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('link-icon');
  const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  circle.setAttribute('cx', '8');
  circle.setAttribute('cy', '8');
  circle.setAttribute('r', '6.25');
  circle.setAttribute('fill', 'none');
  circle.setAttribute('stroke', 'currentColor');
  circle.setAttribute('stroke-width', '1.4');
  const meridian = document.createElementNS('http://www.w3.org/2000/svg', 'ellipse');
  meridian.setAttribute('cx', '8');
  meridian.setAttribute('cy', '8');
  meridian.setAttribute('rx', '2.6');
  meridian.setAttribute('ry', '6.25');
  meridian.setAttribute('fill', 'none');
  meridian.setAttribute('stroke', 'currentColor');
  meridian.setAttribute('stroke-width', '1.2');
  const parallel = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  parallel.setAttribute('d', 'M2 8h12');
  parallel.setAttribute('fill', 'none');
  parallel.setAttribute('stroke', 'currentColor');
  parallel.setAttribute('stroke-width', '1.2');
  svg.append(circle, meridian, parallel);
  return svg;
}

function openUrl(href) {
  if (isExtension && chrome.tabs?.create) {
    chrome.tabs.create({ url: href });
    return;
  }
  window.open(href, '_blank', 'noopener,noreferrer');
}

function renderLinks() {
  const links = extractUrls(bodyInput.value);
  linkGroup.replaceChildren();
  linkGroup.hidden = links.length === 0;
  for (const link of links) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'link-row';
    button.title = link.href;
    const label = document.createElement('span');
    label.className = 'link-label';
    label.textContent = link.label;
    button.append(globeSvg(), label);
    button.addEventListener('click', () => openUrl(link.href));
    linkGroup.append(button);
  }
}

function resizeBody() {
  bodyInput.style.height = 'auto';
  bodyInput.style.height = `${Math.max(140, bodyInput.scrollHeight)}px`;
}

function renderChips() {
  tagEditor.querySelectorAll('.tag-chip').forEach((node) => node.remove());
  for (const tag of state.draft?.tags || []) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'tag-chip';
    chip.setAttribute('aria-label', `移除标签 ${tag}`);
    const label = document.createElement('span');
    label.textContent = tag;
    const mark = document.createElement('span');
    mark.className = 'tag-x';
    mark.setAttribute('aria-hidden', 'true');
    mark.textContent = '×';
    chip.append(label, mark);
    chip.addEventListener('click', () => removeTag(tag));
    tagEditor.insertBefore(chip, tagInput);
  }
  tagInput.placeholder = state.draft?.tags.length ? '' : '添加标签';
}

function updateHostHint() {
  if (!state.draft) return;
  const host = normalizeHost(hostInput.value);
  const current = state.currentHost;
  if (!current) {
    hostHint.textContent = '新标签页和浏览器内部页面不能按网站归类。';
    useHostBtn.hidden = true;
    return;
  }
  if (host === current) {
    hostHint.textContent = '已关联当前打开的网站。';
    useHostBtn.hidden = true;
    return;
  }
  hostHint.textContent = host ? `当前打开的是 ${current}` : `留空则不归类。当前打开的是 ${current}`;
  useHostBtn.hidden = false;
}

function syncFromDom(forceHost) {
  if (!state.draft) return;
  let changed = false;
  if (titleInput.value !== state.draft.title) {
    state.draft.title = titleInput.value;
    changed = true;
  }
  if (bodyInput.value !== state.draft.body) {
    state.draft.body = bodyInput.value;
    changed = true;
  }
  if (forceHost || document.activeElement !== hostInput) {
    const host = normalizeHost(hostInput.value);
    if (host !== state.draft.host) {
      state.draft.host = host;
      changed = true;
    }
    if (document.activeElement !== hostInput && hostInput.value !== host) hostInput.value = host;
  }
  if (changed) {
    state.draft.updatedAt = Date.now();
    state.dirty = true;
  }
}

function markDirty() {
  if (!state.draft) return;
  state.draft.updatedAt = Date.now();
  state.dirty = true;
  scheduleSave();
}

function scheduleSave() {
  clearTimeout(state.saveTimer);
  state.saveTimer = setTimeout(() => { flushSave(); }, 280);
}

function showSaved() {
  if (state.view !== 'editor' || document.visibilityState === 'hidden') return;
  saveState.textContent = '已存储';
  saveState.classList.add('is-visible');
  clearTimeout(state.saveStateTimer);
  state.saveStateTimer = setTimeout(() => saveState.classList.remove('is-visible'), 1200);
}

function upsert(note) {
  const copy = cloneNote(note);
  const index = state.notes.findIndex((item) => item.id === copy.id);
  if (index >= 0) state.notes[index] = copy;
  else state.notes.push(copy);
}

function flushSave({ forceHost = false } = {}) {
  if (!state.draft) return Promise.resolve();
  syncFromDom(forceHost);
  if (state.draftIsNew && !hasContent(state.draft)) {
    state.dirty = false;
    return Promise.resolve();
  }
  if (!state.dirty) return Promise.resolve();
  upsert(state.draft);
  state.dirty = false;
  state.draftIsNew = false;
  return persistNotes().then(showSaved).catch(() => {
    state.dirty = true;
    toast('未能存储，请重试');
  });
}

function commitPendingTag() {
  if (!state.draft || !tagInput.value.trim()) return;
  commitTag(tagInput.value);
}

async function back() {
  clearTimeout(state.saveTimer);
  commitPendingTag();
  clearTimeout(state.saveTimer);
  await flushSave({ forceHost: true });
  state.draft = null;
  state.dirty = false;
  setView('list');
  render();
}

function setScope(scope) {
  if (state.scope === scope) return;
  state.scope = scope;
  listScroll.scrollTop = 0;
  storage.set({ scope }).catch(() => {});
  render();
}

function togglePin() {
  if (!state.draft) return;
  state.draft.pinned = !state.draft.pinned;
  pinSwitch.setAttribute('aria-checked', String(state.draft.pinned));
  markDirty();
}

function useCurrentHost() {
  if (!state.currentHost || !state.draft) return;
  hostInput.value = state.currentHost;
  if (state.draft.host !== state.currentHost) {
    state.draft.host = state.currentHost;
    markDirty();
  }
  updateHostHint();
}

function commitTag(raw) {
  if (!state.draft) return;
  const parts = splitTags(raw);
  tagInput.value = '';
  state.suggestMoved = false;
  state.suggestIndex = 0;
  if (!parts.length) {
    hideSuggest();
    return;
  }
  let added = false;
  for (const tag of parts) {
    if (state.draft.tags.some((item) => sameTag(item, tag))) continue;
    if (state.draft.tags.length >= 12) {
      toast('最多 12 个标签');
      break;
    }
    state.draft.tags.push(tag);
    added = true;
  }
  if (added) markDirty();
  renderChips();
  updateSuggest();
}

function removeTag(tag) {
  if (!state.draft) return;
  state.draft.tags = state.draft.tags.filter((item) => !sameTag(item, tag));
  markDirty();
  renderChips();
  updateSuggest();
}

function hideSuggest() {
  suggest.hidden = true;
  suggest.replaceChildren();
  state.suggestItems = [];
  state.suggestMoved = false;
}

function placeSuggest() {
  const anchor = tagEditor.getBoundingClientRect();
  const appRect = app.getBoundingClientRect();
  suggest.style.width = `${Math.min(anchor.width, appRect.width - 24)}px`;
  suggest.style.left = `${Math.max(8, anchor.left - appRect.left)}px`;
  const below = appRect.bottom - anchor.bottom;
  if (below < 140 && anchor.top - appRect.top > below) {
    suggest.style.top = 'auto';
    suggest.style.bottom = `${appRect.bottom - anchor.top + 6}px`;
  } else {
    suggest.style.bottom = 'auto';
    suggest.style.top = `${anchor.bottom - appRect.top + 6}px`;
  }
}

function updateSuggest() {
  if (!state.draft || document.activeElement !== tagInput) {
    hideSuggest();
    return;
  }
  const query = tagInput.value.trim().replace(/^#+/, '').toLowerCase();
  const existing = allTags(state.notes).filter((tag) => !state.draft.tags.some((item) => sameTag(item, tag)));
  const items = (query ? existing.filter((tag) => tag.toLowerCase().includes(query)) : existing).slice(0, 8);
  state.suggestItems = items;
  if (!items.length) {
    hideSuggest();
    return;
  }
  if (state.suggestIndex >= items.length) state.suggestIndex = 0;
  suggest.replaceChildren();
  items.forEach((tag, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('role', 'option');
    button.textContent = tag;
    button.setAttribute('aria-selected', String(state.suggestMoved && index === state.suggestIndex));
    button.addEventListener('mousedown', (event) => {
      event.preventDefault();
      commitTag(tag);
      tagInput.focus({ preventScroll: true });
    });
    suggest.append(button);
  });
  suggest.hidden = false;
  placeSuggest();
}

function openAlert(note = state.draft) {
  if (!note) return;
  closeMenu();
  state.deleteId = note.id;
  const named = note.title.trim() || note.body.trim();
  const title = displayTitle(note);
  const short = title.length > 18 ? `${title.slice(0, 18)}…` : title;
  alertTitle.textContent = named && title !== '无标题' ? `删除「${short}」？` : '删除这条备忘？';
  alertMessage.textContent = '删除后无法恢复。';
  scrim.hidden = false;
  stage.inert = true;
  alertCancel.focus({ preventScroll: true });
}

function closeAlert() {
  scrim.hidden = true;
  stage.inert = false;
  if (state.view === 'editor') editorScreen.inert = false;
}

async function doDelete() {
  const id = state.deleteId;
  closeAlert();
  clearTimeout(state.saveTimer);
  state.deleteId = null;
  if (state.draft?.id === id) {
    state.draft = null;
    state.dirty = false;
    state.draftIsNew = false;
    setView('list');
  }
  if (id && state.notes.some((note) => note.id === id)) {
    state.notes = state.notes.filter((note) => note.id !== id);
    try {
      await persistNotes();
    } catch {
      toast('未能删除，请重试');
    }
  }
  render();
}

function applyIncoming(raw) {
  const incoming = sanitizeNotes(raw || []);
  if (state.draft) {
    const local = cloneNote(state.draft);
    local.title = titleInput.value;
    local.body = bodyInput.value;
    if (document.activeElement !== hostInput) local.host = normalizeHost(hostInput.value);
    const index = incoming.findIndex((note) => note.id === local.id);
    if (index >= 0) {
      if (local.updatedAt >= incoming[index].updatedAt) incoming[index] = local;
    } else if (!state.draftIsNew || hasContent(local) || state.dirty) {
      incoming.push(local);
    }
  }
  state.notes = incoming;
  const missing = state.view === 'editor' && state.draft && !incoming.some((note) => note.id === state.draft.id);
  if (missing && !state.draftIsNew) {
    state.draft = null;
    state.dirty = false;
    setView('list');
    toast('这条备忘已在另一处删除');
  }
  render();
}

async function refreshHost() {
  if (isExtension) {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      const next = hostFromUrl(tab?.url || '');
      const changed = next !== state.currentHost;
      state.currentHost = next;
      return changed;
    } catch {
      state.currentHost = '';
      return false;
    }
  }
  const next = normalizeHost(params.get('host') || '');
  const changed = next !== state.currentHost;
  state.currentHost = next;
  return changed;
}

function listenForTabs() {
  if (!isExtension || !chrome.tabs?.onActivated) return;
  const onPossible = async () => {
    const changed = await refreshHost();
    if (!changed) return;
    if (state.view === 'list') render();
    else updateHostHint();
  };
  chrome.tabs.onActivated.addListener(() => { onPossible(); });
  chrome.tabs.onUpdated.addListener((_id, info, tab) => {
    if (!tab.active) return;
    if (info.url || info.status === 'complete') onPossible();
  });
}

function listenForStorage() {
  if (!isExtension) return;
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes.scope && state.view === 'list' && !state.dirty) {
      state.scope = changes.scope.newValue === 'all' ? 'all' : 'site';
    }
    if (changes.notes) applyIncoming(changes.notes.newValue);
    else if (changes.scope) render();
  });
}

function bind() {
  panelBtn.hidden = !(document.body.dataset.surface === 'popup' && globalThis.chrome?.sidePanel?.open);
  composeBtn.addEventListener('click', compose);
  panelBtn.addEventListener('click', async () => {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      await chrome.sidePanel.open({ windowId: tab.windowId });
      window.close();
    } catch {
      toast('无法打开侧边栏');
    }
  });
  scopeSite.addEventListener('click', () => setScope('site'));
  scopeAll.addEventListener('click', () => setScope('all'));
  searchInput.addEventListener('input', () => {
    state.query = searchInput.value;
    render();
  });
  searchClear.addEventListener('click', () => {
    state.query = '';
    searchInput.value = '';
    searchInput.focus({ preventScroll: true });
    render();
  });
  exportBtn.addEventListener('click', exportNotes);
  importBtn.addEventListener('click', () => {
    importFile.value = '';
    importFile.click();
  });
  importFile.addEventListener('change', () => {
    const file = importFile.files?.[0];
    importFile.value = '';
    importNotes(file);
  });
  backBtn.addEventListener('click', () => { back(); });
  titleInput.addEventListener('input', () => {
    if (!state.draft || titleInput.value === state.draft.title) return;
    state.draft.title = titleInput.value;
    markDirty();
  });
  titleInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.isComposing) {
      event.preventDefault();
      bodyInput.focus({ preventScroll: true });
    }
  });
  bodyInput.addEventListener('input', () => {
    if (!state.draft) return;
    resizeBody();
    renderLinks();
    if (bodyInput.value === state.draft.body) return;
    state.draft.body = bodyInput.value;
    markDirty();
  });
  hostInput.addEventListener('input', updateHostHint);
  hostInput.addEventListener('blur', () => {
    syncFromDom(true);
    updateHostHint();
    flushSave();
  });
  pinSwitch.addEventListener('click', togglePin);
  pinRow.addEventListener('click', (event) => {
    if (event.target.closest('.switch')) return;
    togglePin();
  });
  useHostBtn.addEventListener('click', useCurrentHost);
  tagInput.addEventListener('focus', updateSuggest);
  tagInput.addEventListener('input', (event) => {
    if (event.isComposing) return;
    if (/[,，]/.test(tagInput.value)) {
      commitTag(tagInput.value);
      return;
    }
    state.suggestMoved = false;
    updateSuggest();
  });
  tagInput.addEventListener('keydown', (event) => {
    if (event.isComposing) return;
    if (event.key === 'Escape' && !suggest.hidden) {
      event.preventDefault();
      event.stopPropagation();
      hideSuggest();
      return;
    }
    if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && !suggest.hidden) {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      state.suggestMoved = true;
      const count = state.suggestItems.length;
      state.suggestIndex = (state.suggestIndex + step + count) % count;
      updateSuggest();
      return;
    }
    if (event.key === 'Enter' || event.key === ',' || event.key === '，') {
      event.preventDefault();
      if (state.suggestMoved && state.suggestItems[state.suggestIndex]) commitTag(state.suggestItems[state.suggestIndex]);
      else commitTag(tagInput.value);
      return;
    }
    if (event.key === 'Backspace' && !tagInput.value && state.draft?.tags.length) {
      event.preventDefault();
      removeTag(state.draft.tags[state.draft.tags.length - 1]);
    }
  });
  tagInput.addEventListener('blur', () => {
    setTimeout(() => {
      if (document.activeElement === tagInput) return;
      if (tagInput.value.trim()) commitTag(tagInput.value);
      else hideSuggest();
    }, 120);
  });
  deleteBtn.addEventListener('click', () => {
    if (state.draftIsNew && !hasContent(state.draft)) {
      back();
      return;
    }
    openAlert();
  });
  menuCopy.addEventListener('click', () => {
    const note = state.notes.find((item) => item.id === state.menuNoteId);
    closeMenu();
    if (note) copyNote(note);
  });
  menuDelete.addEventListener('click', () => {
    const note = state.notes.find((item) => item.id === state.menuNoteId);
    if (note) openAlert(note);
  });
  alertCancel.addEventListener('click', () => {
    closeAlert();
    state.deleteId = null;
    if (state.view === 'editor') deleteBtn.focus({ preventScroll: true });
  });
  alertConfirm.addEventListener('click', () => { doDelete(); });
  scrim.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeAlert();
      return;
    }
    if (event.key !== 'Tab') return;
    event.preventDefault();
    (document.activeElement === alertConfirm ? alertCancel : alertConfirm).focus({ preventScroll: true });
  });
  editorScroll.addEventListener('scroll', () => {
    if (!suggest.hidden) placeSuggest();
  });
  listScroll.addEventListener('scroll', () => {
    if (!rowMenu.hidden) closeMenu();
  });
  window.addEventListener('resize', () => {
    if (!tagScroller.hidden) {
      tagScroller.classList.toggle('is-overflowing', tagScroller.scrollWidth > tagScroller.clientWidth + 2);
    }
  });
  document.addEventListener('pointerdown', (event) => {
    if (!rowMenu.hidden && !event.target.closest('#rowMenu') && !event.target.closest('.more-btn')) closeMenu();
    if (suggest.hidden) return;
    if (event.target.closest('#suggest') || event.target.closest('#tagEditor')) return;
    hideSuggest();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      if (!scrim.hidden) return;
      if (!rowMenu.hidden) {
        closeMenu();
        return;
      }
      if (!suggest.hidden) {
        hideSuggest();
        return;
      }
      const typing = document.activeElement && ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName);
      if (typing) {
        document.activeElement.blur();
        return;
      }
      if (state.view === 'editor') {
        back();
        return;
      }
      if (state.query || state.tag) {
        state.query = '';
        state.tag = null;
        searchInput.value = '';
        render();
      }
      return;
    }
    const meta = event.metaKey || event.ctrlKey;
    if (meta && event.key.toLowerCase() === 'n') {
      event.preventDefault();
      if (state.view === 'editor') back().then(compose);
      else compose();
      return;
    }
    if (meta && event.key.toLowerCase() === 'f' && state.view === 'list') {
      event.preventDefault();
      searchInput.focus({ preventScroll: true });
      return;
    }
    if (event.key === '/' && state.view === 'list' && document.activeElement !== searchInput) {
      event.preventDefault();
      searchInput.focus({ preventScroll: true });
    }
  });
  window.addEventListener('pagehide', () => {
    clearTimeout(state.saveTimer);
    commitPendingTag();
    clearTimeout(state.saveTimer);
    flushSave({ forceHost: true });
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'hidden') return;
    clearTimeout(state.saveTimer);
    commitPendingTag();
    clearTimeout(state.saveTimer);
    flushSave({ forceHost: true });
  });
}

async function init() {
  if (preview) {
    const theme = params.get('theme');
    if (theme === 'dark' || theme === 'light') document.documentElement.dataset.theme = theme;
    if (params.get('reset') === '1') {
      localStorage.removeItem(`${prefix}:notes`);
      localStorage.removeItem(`${prefix}:scope`);
    }
  }
  bind();
  const demo = preview && params.get('demo') === '1' && params.get('screen') !== 'empty';
  if (demo) {
    state.notes = demoNotes();
    state.scope = params.get('scope') === 'all' ? 'all' : 'site';
  } else {
    try {
      const data = await storage.get({ notes: [], scope: 'site' });
      state.notes = sanitizeNotes(data.notes);
      state.scope = data.scope === 'all' ? 'all' : 'site';
    } catch {
      toast('没有读到已保存的备忘');
    }
  }
  await refreshHost();
  render();
  if (preview && params.get('screen') === 'editor') {
    const note = state.notes.find((item) => item.host === state.currentHost) || state.notes[0];
    if (note) openEditor(note, false);
  }
  listenForTabs();
  listenForStorage();
  requestAnimationFrame(() => {
    requestAnimationFrame(() => stage.classList.remove('no-animate'));
  });
  setInterval(() => {
    if (state.view === 'list') renderNotes();
    else if (state.view === 'editor') renderToolbar();
  }, 30000);
}

init();
