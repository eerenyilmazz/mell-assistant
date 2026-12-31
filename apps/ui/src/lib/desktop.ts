import { invoke, isTauri } from '@tauri-apps/api/core';

/**
 * Inside the Mell desktop window, the shell holds the launch token it read from the backend and
 * gives it out once (ADR 0030). In a browser this is always null and the user pastes the token.
 */
export async function desktopLaunchToken(): Promise<string | null> {
  if (!isTauri()) return null;
  try {
    return await invoke<string | null>('take_launch_token');
  } catch {
    return null;
  }
}

export interface UpdateInfo {
  version: string;
  notes: string | null;
}

export const inDesktop = (): boolean => isTauri();

/** Asks the shell for a signed update; throws the shell's reason (for example: no key yet). */
export function checkForUpdate(): Promise<UpdateInfo | null> {
  return invoke<UpdateInfo | null>('update_check');
}

/**
 * ADR 0027: the user approved, then the backend waits for running turns and takes the backup
 * snapshot, and only then does the shell install (and restart). Each step stops the next on error.
 */
export async function approveUpdate(preflight: () => Promise<unknown>): Promise<void> {
  await preflight();
  await invoke('update_install');
}
