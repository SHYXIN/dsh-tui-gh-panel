import test from 'node:test';
import assert from 'node:assert/strict';
import { repoFromUrl, normalizeRepository, checkOf } from '../lib/types/gh.js';

test('repoFromUrl parses https / ssh urls and strips .git', () => {
  assert.equal(repoFromUrl('https://github.com/SHYXIN/dsh-tui-gh-panel.git'), 'SHYXIN/dsh-tui-gh-panel');
  assert.equal(repoFromUrl('https://github.com/SHYXIN/dsh-tui-gh-panel'), 'SHYXIN/dsh-tui-gh-panel');
  assert.equal(repoFromUrl('git@github.com:ccch1mneyyy/dsh-TUI.git'), 'ccch1mneyyy/dsh-TUI');
  assert.equal(repoFromUrl('https://gitlab.com/group/sub/repo.git'), 'group/sub');
  assert.equal(repoFromUrl('not a url'), null);
  assert.equal(repoFromUrl(''), null);
});

test('normalizeRepository accepts the object and string shapes gh shipped', () => {
  assert.equal(normalizeRepository({ nameWithOwner: 'o/r' }), 'o/r');
  assert.equal(normalizeRepository({ name: 'r' }), 'r');
  assert.equal(normalizeRepository('o/r'), 'o/r');
  assert.equal(normalizeRepository(null), '');
  assert.equal(normalizeRepository(undefined), '');
  assert.equal(normalizeRepository({ unrelated: true }), '');
});

test('checkOf collapses a mixed statusCheckRollup to the worst state', () => {
  assert.equal(checkOf([]), null);
  assert.equal(checkOf(undefined), null);
  assert.equal(checkOf([{ state: 'SUCCESS' }, { state: 'SUCCESS' }]), 'passing');
  assert.equal(checkOf([{ state: 'SUCCESS' }, { conclusion: 'FAILURE' }]), 'failing');
  assert.equal(checkOf([{ state: 'IN_PROGRESS' }, { state: 'SUCCESS' }]), 'pending');
  assert.equal(checkOf([{ status: 'completed', conclusion: 'TIMED_OUT' }]), 'failing');
  assert.equal(checkOf([{ state: 'SUCCESS' }, { state: 'ERROR' }]), 'failing');
});
