/**
 * registry.ts: Wrapper around the WebMCP Imperative API
 * Supports window.toolManager (W3C PR #416), document.modelContext (Chrome Origin Trial),
 * and legacy navigator.modelContext.
 */

import { ToolMetadata, ToolAnnotations } from './analyzer.js';

// ---------------------------------------------------------------------------
// WebMCP type declarations (not yet in TypeScript DOM lib)
// ---------------------------------------------------------------------------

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
  registerTool(
    tool: WebMCPTool | ToolManagerTool,
    options?: ModelContextRegisterOptions,
  ): Promise<void> | void;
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

// ---------------------------------------------------------------------------
// Registry
// ---------------------------------------------------------------------------

/** Tracks registered tools: form element -> tool name */
const registeredTools = new Map<HTMLFormElement, string>();
/** Tracks abort controllers for registrations, enabling signal-based unregister */
const registrationControllers = new Map<HTMLFormElement, AbortController>();

type BackendKind = 'toolManager' | 'modelContext';

function resolveBackend(): { ctx: ModelContextLike; kind: BackendKind } | null {
  if (typeof window !== 'undefined' && window.toolManager) {
    return { ctx: window.toolManager, kind: 'toolManager' };
  }
  if (typeof document !== 'undefined' && document.modelContext) {
    return { ctx: document.modelContext, kind: 'modelContext' };
  }
  if (typeof navigator !== 'undefined' && navigator.modelContext) {
    return { ctx: navigator.modelContext, kind: 'modelContext' };
  }
  return null;
}

/**
 * Resolve the active WebMCP registration context.
 * Prefers window.toolManager (W3C PR #416), then document.modelContext (Chrome Origin Trial),
 * and falls back to navigator.modelContext for older Chrome builds and polyfills.
 */
export function getModelContext(): ModelContextLike | null {
  return resolveBackend()?.ctx ?? null;
}

/** True if the browser exposes a WebMCP ToolManager or ModelContext */
export function isWebMCPSupported(): boolean {
  return resolveBackend() !== null;
}

/**
 * Signal to the browser that tools are being registered asynchronously (Chrome 160+).
 * Safe no-op on browsers that do not implement waitForToolsUntil().
 */
export function waitForToolsUntil(promise: Promise<unknown>): void {
  const ctx = getModelContext();
  if (!ctx || typeof ctx.waitForToolsUntil !== 'function') return;
  try {
    // Attach a no-op rejection handler so a failed scan never causes an unhandled rejection.
    ctx.waitForToolsUntil(promise.catch(() => undefined));
  } catch {
    // Best-effort
  }
}

/**
 * Dispatch a WebMCP lifecycle event ('toolactivated' or 'toolcancel').
 * Per updated Chrome WebMCP docs, dispatches on document.modelContext / window.toolManager
 * when it is an EventTarget, and also dispatches on window for backward compatibility.
 * Sets both `event.toolName` (spec) and `event.detail.toolName` (legacy).
 */
export function dispatchModelContextEvent(
  type: 'toolactivated' | 'toolcancel',
  toolName: string,
): void {
  const makeEvent = (): CustomEvent<{ toolName: string }> => {
    const ev = new CustomEvent(type, { detail: { toolName } });
    Object.defineProperty(ev, 'toolName', { value: toolName, enumerable: true });
    return ev;
  };

  const ctx = getModelContext();
  if (ctx && typeof ctx.dispatchEvent === 'function') {
    try {
      ctx.dispatchEvent(makeEvent());
    } catch {
      // Ignore if context is a non-EventTarget mock
    }
  }

  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(makeEvent());
  }
}

function toToolManagerPayload(toolDef: WebMCPTool): ToolManagerTool {
  const naturalLanguageProperties: ToolManagerTool['naturalLanguageProperties'] = {
    description: toolDef.description,
    inputSchema: toolDef.inputSchema,
  };
  if (toolDef.outputSchema) naturalLanguageProperties.outputSchema = toolDef.outputSchema;
  if (toolDef.annotations && Object.keys(toolDef.annotations).length > 0) {
    naturalLanguageProperties.annotations = toolDef.annotations;
  }
  const payload: ToolManagerTool = {
    name: toolDef.name,
    naturalLanguageProperties,
    execute: toolDef.execute,
  };
  if (toolDef.title) payload.title = toolDef.title;
  return payload;
}

/**
 * Register a tool definition and return an AbortController that unregisters it.
 * Returns null if WebMCP is unsupported or registration was rejected.
 */
export async function registerToolDefinition(
  toolDef: WebMCPTool,
  debug = false,
): Promise<AbortController | null> {
  const backend = resolveBackend();
  if (!backend) return null;
  const { ctx, kind } = backend;

  const payload: WebMCPTool | ToolManagerTool =
    kind === 'toolManager' ? toToolManagerPayload(toolDef) : toolDef;

  const controller = new AbortController();
  try {
    await ctx.registerTool(payload, { signal: controller.signal });
    return controller;
  } catch (err) {
    // Legacy Chrome could hold a stale registration from a previous page load.
    // Only the legacy API offers unregister-by-name, so only retry there.
    if (isDuplicateNameError(err) && typeof ctx.unregisterTool === 'function') {
      try {
        await ctx.unregisterTool(toolDef.name);
        await ctx.registerTool(payload, { signal: controller.signal });
        return controller;
      } catch (retryErr) {
        err = retryErr;
      }
    }
    if (debug) warnRegistrationError(toolDef.name, err);
    return null;
  }
}

/** Unregister a tool registered via registerToolDefinition. */
export async function unregisterToolDefinition(name: string, controller: AbortController | undefined): Promise<void> {
  // Spec: aborting the registration signal unregisters the tool.
  controller?.abort();
  // Legacy builds may not honour the signal, so also unregister by name where that API exists.
  try {
    await getModelContext()?.unregisterTool?.(name);
  } catch {
    // Tool may have already been removed
  }
}

function isDuplicateNameError(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'InvalidStateError';
}

function warnRegistrationError(name: string, err: unknown): void {
  const kind = err instanceof DOMException ? err.name : '';
  const hint =
    kind === 'NotAllowedError' ? ' The "tools" Permissions Policy blocks this document (cross-origin iframes need allow="tools").' :
    kind === 'SecurityError' ? ' WebMCP requires an origin-keyed agent cluster (is document.domain set?).' :
    kind === 'InvalidStateError' ? ' Check for a duplicate name, an invalid name (allowed: A-Z a-z 0-9 _ - .), or an empty description.' :
    '';
  console.warn(`[auto-webmcp] registerTool("${name}") failed: ${String(err)}.${hint}`);
}

/** Output schema for form tool results (emitted on window.toolManager via naturalLanguageProperties). */
const FORM_OUTPUT_SCHEMA = {
  type: 'object',
  properties: {
    content: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          type: { type: 'string', const: 'text' },
          text: { type: 'string' },
        },
        required: ['type', 'text'],
      },
    },
  },
  required: ['content'],
};

/**
 * Register a form as a WebMCP tool.
 * Silently no-ops if WebMCP is not supported.
 */
export async function registerFormTool(
  form: HTMLFormElement,
  metadata: ToolMetadata,
  execute: ExecuteFn,
  debug = false,
): Promise<void> {
  const backend = resolveBackend();
  if (!backend) return;

  // Unregister any previously-registered tool for this same form element
  if (registeredTools.has(form)) {
    await unregisterFormTool(form);
  }

  const toolDef: WebMCPTool = {
    name: metadata.name,
    description: metadata.description,
    inputSchema: metadata.inputSchema,
    execute,
  };
  if (backend.kind === 'toolManager') toolDef.outputSchema = FORM_OUTPUT_SCHEMA;
  if (metadata.title) toolDef.title = metadata.title;
  if (metadata.annotations && Object.keys(metadata.annotations).length > 0) {
    toolDef.annotations = metadata.annotations;
  }

  const controller = await registerToolDefinition(toolDef, debug);
  if (controller) registrationControllers.set(form, controller);

  // Track even when the browser rejected it: local handlers and form:registered still work.
  registeredTools.set(form, metadata.name);
}

/**
 * Unregister the WebMCP tool associated with a form element.
 * Silently no-ops if not registered or WebMCP not supported.
 */
export async function unregisterFormTool(form: HTMLFormElement): Promise<void> {
  const name = registeredTools.get(form);
  if (!name) return;

  await unregisterToolDefinition(name, registrationControllers.get(form));
  registrationControllers.delete(form);
  registeredTools.delete(form);
}

/** Get the registered tool name for a form, if any */
export function getRegisteredToolName(form: HTMLFormElement): string | undefined {
  return registeredTools.get(form);
}

/** Return a snapshot of all currently registered form→name pairs */
export function getAllRegisteredTools(): Array<{ form: HTMLFormElement; name: string }> {
  return Array.from(registeredTools.entries()).map(([form, name]) => ({ form, name }));
}

/** Unregister all tools (e.g. on teardown) */
export async function unregisterAll(): Promise<void> {
  const entries = Array.from(registeredTools.entries());
  await Promise.all(entries.map(([form]) => unregisterFormTool(form)));
}
