import test from 'node:test';
import assert from 'node:assert/strict';
import { repoFromUrl, normalizeRepository, normalizeStarredEdge, checkSummary } from '../lib/types/gh.js';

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

test('normalizeStarredEdge accepts starredRepositories edges and bare nodes', () => {
  assert.deepEqual(
    normalizeStarredEdge({ starredAt: '2026-11-30T00:00:00Z', node: { nameWithOwner: 'o/r', visibility: 'PUBLIC', isPrivate: false } }),
    { nameWithOwner: 'o/r', visibility: 'PUBLIC', starredAt: '2026-11-30T00:00:00Z' },
  );
  assert.equal(normalizeStarredEdge({ node: { nameWithOwner: 'o/r', isPrivate: true } }).visibility, 'PRIVATE');
  assert.equal(normalizeStarredEdge({ node: { nameWithOwner: 'o/r' } }).starredAt, '');
  assert.equal(normalizeStarredEdge({ nameWithOwner: 'o/r' }).nameWithOwner, 'o/r');
  assert.equal(normalizeStarredEdge({ name: 'no-owner' }), null);
  assert.equal(normalizeStarredEdge(null), null);
  assert.equal(normalizeStarredEdge('junk'), null);
});

test('checkSummary collapses a mixed statusCheckRollup, keeping the failing name', () => {
  assert.deepEqual(checkSummary([]), { check: null, checkName: null });
  assert.deepEqual(checkSummary(undefined), { check: null, checkName: null });
  assert.deepEqual(checkSummary([{ state: 'SUCCESS' }, { state: 'SUCCESS' }]), { check: 'passing', checkName: null });
  assert.deepEqual(checkSummary([{ state: 'SUCCESS' }, { conclusion: 'FAILURE', name: 'ci-lint' }]), { check: 'failing', checkName: 'ci-lint' });
  assert.equal(checkSummary([{ state: 'IN_PROGRESS' }, { state: 'SUCCESS' }]).check, 'pending');
  assert.deepEqual(checkSummary([{ status: 'completed', conclusion: 'TIMED_OUT', context: 'e2e' }]), { check: 'failing', checkName: 'e2e' });
  assert.equal(checkSummary([{ state: 'SUCCESS' }, { state: 'ERROR' }]).check, 'failing');
});
