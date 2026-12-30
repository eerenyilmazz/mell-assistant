import type { ToolResponse } from '@mell/contracts';
import type { StoredTool, ToolDefinition, ToolStatus } from './tool-definition.js';

/** Persistence port for devices and pinned tool definitions. */
export interface ToolRepository {
  /** Creates the device for the owner on first use; returns its id. */
  ensureDevice(name: string): Promise<string>;
  stored(deviceId: string): Promise<StoredTool[]>;
  /** Records what the server offers now and the status the state machine chose. */
  record(
    deviceId: string,
    definition: ToolDefinition,
    hash: string,
    status: ToolStatus,
  ): Promise<void>;
  list(): Promise<ToolResponse[]>;
  /** Activates the tool only if `hash` is still its pending hash. Undefined: no match. */
  approve(id: string, hash: string): Promise<ToolResponse | undefined>;
  /** Exists, regardless of status. */
  exists(id: string): Promise<boolean>;
}
