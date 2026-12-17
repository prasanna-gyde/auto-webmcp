/**
 * registry.ts: Wrapper around the WebMCP Imperative API
 * Supports window.toolManager (W3C PR #416), document.modelContext (Chrome Origin Trial),
 * and legacy navigator.modelContext.
 */
import { ToolMetadata, ToolAnnotations } from './analyzer.js';
export interface WebMCPTool {
    name: string;
    description: string;
    inputSchema: object;
    outputSchema?: object;
    title?: string;
    annotations?: ToolAnnotations;
    execute: ExecuteFn;
}
/**
 * Tool shape for window.toolManager (W3C PR #416): semantic metadata is grouped
 * under naturalLanguageProperties so the browser knows to expose it to AI agents.
 */
export interface ToolManagerTool {
    name: string;
    title?: string;
    naturalLanguageProperties: {
        description: string;
        inputSchema: object;
        outputSchema?: object;
        annotations?: ToolAnnotations;
    };
    execute: ExecuteFn;
}
/**
 * Current spec passes `{ signal }` as the second argument. Legacy Chrome builds
 * passed a client object exposing requestUserInteraction().
 */
export type ExecuteFn = (params: Record<string, unknown>, options?: unknown) => Promise<unknown>;
interface ModelContextRegisterOptions {
    signal?: AbortSignal;
}
/**
 * The subset of the WebMCP ModelContext / ToolManager interface this library relies on.
 * New spec (PR #416): window.toolManager with naturalLanguageProperties and waitForToolsUntil.
 * Origin Trial spec: document.modelContext, unregister by aborting the signal.
 * Legacy Chrome builds: navigator.modelContext with unregisterTool(name).
 */
export interface ModelContextLike {
    registerTool(tool: WebMCPTool | ToolManagerTool, options?: ModelContextRegisterOptions): Promise<void> | void;
    /** Chrome 160+ / PR #373: tell agents to wait for async registration to settle. */
    waitForToolsUntil?(promise: Promise<unknown>): void;
    /** Legacy only. Removed from the spec in favour of AbortSignal. */
    unregisterTool?(name: string): Promise<void> | void;
    /** EventTarget methods when the context supports toolactivated / toolcancel events. */
    dispatchEvent?(event: Event): boolean;
}
declare global {
    interface Window {
        toolManager?: ModelContextLike | null;
    }
    interface Document {
        modelContext?: ModelContextLike | null;
    }
    interface Navigator {
        modelContext?: ModelContextLike;
    }
}
/**
 * Resolve the active WebMCP registration context.
 * Prefers window.toolManager (W3C PR #416), then document.modelContext (Chrome Origin Trial),
 * and falls back to navigator.modelContext for older Chrome builds and polyfills.
 */
export declare function getModelContext(): ModelContextLike | null;
/** True if the browser exposes a WebMCP ToolManager or ModelContext */
export declare function isWebMCPSupported(): boolean;
/**
 * Signal to the browser that tools are being registered asynchronously (Chrome 160+).
 * Safe no-op on browsers that do not implement waitForToolsUntil().
 */
export declare function waitForToolsUntil(promise: Promise<unknown>): void;
/**
 * Dispatch a WebMCP lifecycle event ('toolactivated' or 'toolcancel').
 * Per updated Chrome WebMCP docs, dispatches on document.modelContext / window.toolManager
 * when it is an EventTarget, and also dispatches on window for backward compatibility.
 * Sets both `event.toolName` (spec) and `event.detail.toolName` (legacy).
 */
export declare function dispatchModelContextEvent(type: 'toolactivated' | 'toolcancel', toolName: string): void;
/**
 * Register a tool definition and return an AbortController that unregisters it.
 * Returns null if WebMCP is unsupported or registration was rejected.
 */
export declare function registerToolDefinition(toolDef: WebMCPTool, debug?: boolean): Promise<AbortController | null>;
/** Unregister a tool registered via registerToolDefinition. */
export declare function unregisterToolDefinition(name: string, controller: AbortController | undefined): Promise<void>;
/**
 * Register a form as a WebMCP tool.
 * Silently no-ops if WebMCP is not supported.
 */
export declare function registerFormTool(form: HTMLFormElement, metadata: ToolMetadata, execute: ExecuteFn, debug?: boolean): Promise<void>;
/**
 * Unregister the WebMCP tool associated with a form element.
 * Silently no-ops if not registered or WebMCP not supported.
 */
export declare function unregisterFormTool(form: HTMLFormElement): Promise<void>;
/** Get the registered tool name for a form, if any */
export declare function getRegisteredToolName(form: HTMLFormElement): string | undefined;
/** Return a snapshot of all currently registered form→name pairs */
export declare function getAllRegisteredTools(): Array<{
    form: HTMLFormElement;
    name: string;
}>;
/** Unregister all tools (e.g. on teardown) */
export declare function unregisterAll(): Promise<void>;
export {};
//# sourceMappingURL=registry.d.ts.map