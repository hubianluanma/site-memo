import assert from 'node:assert/strict';
import test from 'node:test';
import {
  allTags,
  countForHost,
  createNote,
  displayTitle,
  filterNotes,
  formatTime,
  groupNotes,
  hostFromUrl,
  noteFromSelection,
  monogram,
  mergeNotes,
  normalizeHost,
  normalizeTag,
  notesFromPayload,
  notesPayload,
  extractUrls,
  previewText,
  sameTag,
  sanitizeNotes,
} from './model.js';

test('normalizes websites and ignores browser-internal pages', () => {
  assert.equal(normalizeHost('https://www.GitHub.com/foo?q=1'), 'github.com');
  assert.equal(normalizeHost('WWW.Example.com'), 'example.com');
  assert.equal(normalizeHost('localhost:3000/app'), 'localhost:3000');
  assert.equal(hostFromUrl('http://127.0.0.1:8080/notes'), '127.0.0.1:8080');
  assert.equal(hostFromUrl('chrome://newtab'), '');
  assert.equal(hostFromUrl('about:blank'), '');
  assert.equal(hostFromUrl('file:///tmp/a.txt'), '');
  assert.equal(normalizeHost('notes'), '');
});

test('normalizes tags and treats latin case as the same tag', () => {
  assert.equal(normalizeTag('  #设计规范  '), '设计规范');
  assert.equal(normalizeTag(''), '');
  assert.equal(sameTag('API', 'api'), true);
  assert.equal(sameTag('设计', '规范'), false);
});

test('filters by the open website, tag, and search text', () => {
  const notes = [
    { title: '接口', body: '分页', host: 'github.com', tags: ['API'], pinned: false },
    { title: '配色', body: '系统蓝', host: 'developer.apple.com', tags: ['设计'], pinned: true },
    { title: '', body: '买咖啡', host: '', tags: ['生活'], pinned: false },
  ];
  assert.equal(filterNotes(notes, { scope: 'site', host: 'github.com' }).length, 1);
  assert.equal(filterNotes(notes, { scope: 'site', host: '' }).length, 0);
  assert.equal(filterNotes(notes, { scope: 'all', tag: 'api' }).length, 1);
  assert.equal(filterNotes(notes, { scope: 'all', query: '咖啡' })[0].host, '');
});

test('groups the current website first and leaves uncategorized notes last', () => {
  const notes = [
    { host: 'github.com', pinned: false, updatedAt: 10, title: '', body: '', tags: [] },
    { host: 'developer.apple.com', pinned: true, updatedAt: 5, title: '', body: '', tags: ['设计'] },
    { host: 'developer.apple.com', pinned: false, updatedAt: 50, title: '', body: '', tags: [] },
    { host: '', pinned: false, updatedAt: 100, title: '', body: '', tags: [] },
  ];
  const groups = groupNotes(notes, 'developer.apple.com');
  assert.deepEqual(groups.map((group) => group.host), ['developer.apple.com', 'github.com', '']);
  assert.deepEqual(groups.map((group) => group.label || '未分类'), ['developer.apple.com', 'github.com', '未分类']);
  assert.equal(groups[0].notes[0].pinned, true);
  assert.deepEqual(allTags(notes), ['设计']);
});

test('builds a title and preview from plain text', () => {
  assert.equal(displayTitle({ title: '标题', body: '第一行' }), '标题');
  assert.equal(displayTitle({ title: '  ', body: '第一行\n第二行' }), '第一行');
  assert.equal(displayTitle({ title: '', body: '  ' }), '无标题');
  assert.equal(previewText({ title: '', body: '第一行\n第二行' }), '第二行');
  assert.equal(previewText({ title: '标题', body: '正文' }), '正文');
});

test('formats recent times in Chinese', () => {
  const now = Date.parse('2026-12-10T12:00:00');
  assert.equal(formatTime(now - 10_000, now), '刚刚');
  assert.equal(formatTime(now - 5 * 60_000, now), '5 分钟前');
  assert.equal(formatTime(now - 3 * 3600_000, now), '3 小时前');
  assert.equal(formatTime(now - 26 * 3600_000, now), '昨天');
  assert.equal(formatTime(Date.parse('2026-03-02T08:00:00'), now), '3月2日');
  assert.equal(formatTime(Date.parse('2024-01-02T08:00:00'), now), '2024年1月2日');
  assert.equal(formatTime(now - 5 * 60_000, now, 'zh-Hant'), '5 分鐘前');
  assert.equal(formatTime(now - 5 * 60_000, now, 'ja'), '5分前');
});

test('drops invalid notes and counts a website', () => {
  const notes = sanitizeNotes([
    { id: 'a', title: '甲', body: '', host: 'https://www.github.com', tags: ['#工作', '工作', 'API'], pinned: 1 },
    { id: 'a', title: '重复', body: '' },
    { title: '没有 id' },
    null,
  ]);
  assert.equal(notes.length, 1);
  assert.equal(notes[0].host, 'github.com');
  assert.deepEqual(notes[0].tags, ['工作', 'API']);
  assert.equal(notes[0].pinned, true);
  assert.equal(countForHost(notes, 'github.com'), 1);
  assert.equal(createNote({ host: 'https://www.apple.com', id: 'n1', now: 5 }).host, 'apple.com');
});

test('finds clickable http links and ignores duplicates and other schemes', () => {
  const links = extractUrls('文档在 https://www.apple.com/cn/ ，以及 www.github.com/foo。再写一次 https://www.apple.com/cn/');
  assert.deepEqual(links.map((link) => link.label), ['https://www.apple.com/cn/', 'www.github.com/foo']);
  assert.equal(links[1].href, 'https://www.github.com/foo');
  assert.deepEqual(extractUrls('javascript:alert(1)'), []);
  assert.equal(extractUrls('本地 http://localhost:3000/a)').length, 1);
});

test('turns a page selection into a note for that website', () => {
  const note = noteFromSelection('第一行\n第二行', 'https://www.github.com/foo', 9, '  页面标题  ');
  assert.equal(note.host, 'github.com');
  assert.equal(note.body, '第一行\n第二行');
  assert.equal(note.title, '页面标题');
  assert.equal(note.createdAt, 9);
  const fallback = noteFromSelection('第一行\n第二行', 'https://github.com/foo', 9, '  ');
  assert.equal(fallback.title, '第一行');
  assert.equal(noteFromSelection('   ', 'https://github.com'), null);
  assert.equal(noteFromSelection('记一下', 'chrome://extensions'), null);
  assert.equal(noteFromSelection('记一下', 'file:///tmp/a.txt'), null);
});

test('exports notes and merges a backup without dropping newer local edits', () => {
  const local = [createNote({ host: 'github.com', id: 'a', now: 10 })];
  local[0].title = '本地';
  local[0].updatedAt = 20;
  const payload = notesPayload(local, 30);
  assert.equal(payload.app, '备忘录');
  assert.equal(notesFromPayload(JSON.stringify(payload))[0].title, '本地');
  assert.equal(notesFromPayload('{'), null);
  assert.equal(notesFromPayload('{"notes":{}}'), null);

  const older = { ...local[0], title: '旧备份', updatedAt: 15 };
  const newer = { ...local[0], title: '新备份', updatedAt: 40 };
  const extra = createNote({ host: 'apple.com', id: 'b', now: 12 });
  extra.body = '新的一条';
  const kept = mergeNotes(local, [older, extra]);
  assert.equal(kept.added, 1);
  assert.equal(kept.updated, 0);
  assert.equal(kept.notes.find((note) => note.id === 'a').title, '本地');
  const replaced = mergeNotes(local, [newer]);
  assert.equal(replaced.updated, 1);
  assert.equal(replaced.notes[0].title, '新备份');
});

test('monogram uses the first readable character', () => {
  assert.equal(monogram('github.com'), 'G');
  assert.equal(monogram(''), '·');
});
