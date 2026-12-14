import assert from 'node:assert/strict';
import test from 'node:test';
import { createLock, isValidPasscode, normalizePasscode, sanitizeLock, verifyLock } from './lock.js';
import { languageLabel, normalizeLanguage, setLanguage, t } from './i18n.js';

test('normalizes passcodes and requires six digits', () => {
  assert.equal(normalizePasscode('12 34ab56'), '123456');
  assert.equal(isValidPasscode('123'), false);
  assert.equal(isValidPasscode('1234'), false);
  assert.equal(isValidPasscode('123456'), true);
  assert.equal(normalizePasscode('1234567'), '123456');
});

test('creates and verifies a passcode lock', async () => {
  const lock = await createLock('246801');
  assert.ok(lock.salt);
  assert.ok(lock.hash);
  assert.equal(await verifyLock(lock, '246801'), true);
  assert.equal(await verifyLock(lock, '000000'), false);
  assert.equal(sanitizeLock({ salt: lock.salt, hash: lock.hash, iterations: lock.iterations }).hash, lock.hash);
  assert.equal(sanitizeLock(null), null);
});

test('switches interface language strings', () => {
  setLanguage('en');
  assert.equal(normalizeLanguage('EN-US'), 'en');
  assert.equal(t('settings'), 'Settings');
  assert.equal(t('countSite', { host: 'a.com', count: 2 }), 'a.com · 2');
  assert.equal(languageLabel('en'), 'English');
  setLanguage('zh-TW');
  assert.equal(normalizeLanguage('zh-HK'), 'zh-Hant');
  assert.equal(t('settings'), '設定');
  assert.equal(languageLabel('zh-Hant'), '繁體中文');
  setLanguage('ja-JP');
  assert.equal(t('settings'), '設定');
  assert.equal(t('countAll', { count: 3 }), 'すべて · 3件');
  assert.equal(languageLabel('ja'), '日本語');
  setLanguage('zh');
  assert.equal(t('settings'), '设置');
  assert.equal(languageLabel('zh'), '简体中文');
});
