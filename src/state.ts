/**
 * Persistent convenience state (`~/.dsh-tui/gh-panel.json`): the picked repo
 * and the per-section fold layout. Anything here is a preference, never a
 * credential — failures degrade silently because a preference file must not
 * break activation.
 */

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';

export interface GhPanelState {
  repo?: string | null;
  fold?: { pr: boolean; issue: boolean; disc: boolean; repo: boolean; repos: boolean };
}

export function stateFilePath(): string {
  return path.join(homedir(), '.dsh-tui', 'gh-panel.json');
}

export async function loadState(): Promise<GhPanelState> {
  try {
    const raw = await readFile(stateFilePath(), 'utf8');
    const parsed = JSON.parse(raw) as GhPanelState;
    return typeof parsed === 'object' && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

export async function saveState(partial: GhPanelState): Promise<void> {
  try {
    const state = { ...await loadState(), ...partial };
    await mkdir(path.dirname(stateFilePath()), { recursive: true });
    await writeFile(stateFilePath(), `${JSON.stringify(state, null, 2)}\n`, 'utf8');
  } catch {
    // Convenience state only — never fail the plugin over it.
  }
}
