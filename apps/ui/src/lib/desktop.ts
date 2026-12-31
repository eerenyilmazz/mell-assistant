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
