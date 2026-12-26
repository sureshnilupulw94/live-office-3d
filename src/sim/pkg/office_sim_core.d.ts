/* tslint:disable */
/* eslint-disable */

export class OfficeSimulation {
    free(): void;
    [Symbol.dispose](): void;
    getAgentRoute(id: number): Float32Array;
    constructor();
    setActivityMode(mode: string): void;
    step(delta_seconds: number): void;
    readonly agentBufferLength: number;
    readonly agentCount: number;
    readonly agentStride: number;
    readonly agents: Float32Array;
    readonly roomOccupancy: Uint8Array;
    timeMinutes: number;
}

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly __wbg_officesimulation_free: (a: number, b: number) => void;
    readonly officesimulation_agentBufferLength: (a: number) => number;
    readonly officesimulation_agentCount: (a: number) => number;
    readonly officesimulation_agentStride: (a: number) => number;
    readonly officesimulation_agents: (a: number) => [number, number];
    readonly officesimulation_getAgentRoute: (a: number, b: number) => [number, number];
    readonly officesimulation_new: () => number;
    readonly officesimulation_roomOccupancy: (a: number) => [number, number];
    readonly officesimulation_setActivityMode: (a: number, b: number, c: number) => void;
    readonly officesimulation_set_timeMinutes: (a: number, b: number) => void;
    readonly officesimulation_step: (a: number, b: number) => void;
    readonly officesimulation_timeMinutes: (a: number) => number;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
