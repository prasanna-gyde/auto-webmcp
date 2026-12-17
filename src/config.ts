/**
 * config.ts: User configuration merging & defaults
 */

import type { CountryPack } from './packs/types.js';

export interface FormOverride {
  name?: string;
  description?: string;
}

export interface AutoWebMCPConfig {
  /**
   * CSS selectors for forms to skip. E.g. ['#login-form', '[data-no-webmcp]']
   */
  exclude?: string[];

  /**
   * If true, agent-invoked forms are auto-submitted without human confirmation.
   * Default: false
   */
  autoSubmit?: boolean;

  /**
   * How to handle forms that already use native declarative WebMCP attributes.
   * - skip: do not imperatively register forms with toolname
   * - augment: keep native declarative registration, attach SubmitEvent.agentInvoked +
   *   respondWith() sanitization/redaction and emit compliance warnings in debug mode
   * - force: always register imperatively even when toolname exists
   * Default: skip
   */
  declarativeMode?: 'skip' | 'augment' | 'force';

  /**
   * Parameter binding behavior for execute() input keys.
   */
  paramBinding?: {
    /**
     * If true, resolve semantically similar parameter keys to schema keys.
     * Default: true
     */
    enableAliasResolution?: boolean;
    /**
     * If true, only exact schema keys are accepted (disables alias resolution).
     * Default: false
     */
    strict?: boolean;
  };

  /**
   * Execution behavior controls.
   */
  execution?: {
    /**
     * Max time to wait for submit/result before returning a deterministic timeout state.
     * Default: 15000
     */
    timeoutMs?: number;
  };

  /**
   * Per-form name/description overrides keyed by CSS selector.
   */
  overrides?: Record<string, FormOverride>;

  /**
   * When true, skip filling any form field that already has a non-empty value.
   * Useful for forms with pre-populated defaults (e.g. Salesforce Lightning) where
   * the agent should only fill blank fields. Default: false
   */
  preserveExisting?: boolean;

  /**
   * Country packs that redact personal identifiers and add format patterns,
   * e.g. `import { india } from 'auto-webmcp/packs/in'`. Core safety rules
   * (credentials, card data, restricted national IDs) apply without any pack.
   */
  packs?: CountryPack[];

  /**
   * Log registered tools to console on init. Default: false
   */
  debug?: boolean;
}

export interface ResolvedConfig {
  exclude: string[];
  autoSubmit: boolean;
  declarativeMode: 'skip' | 'augment' | 'force';
  paramBinding: {
    enableAliasResolution: boolean;
    strict: boolean;
  };
  execution: {
    timeoutMs: number;
  };
  overrides: Record<string, FormOverride>;
  preserveExisting: boolean;
  packs: CountryPack[];
  debug: boolean;
}

export function resolveConfig(userConfig?: AutoWebMCPConfig): ResolvedConfig {
  const strict = userConfig?.paramBinding?.strict ?? false;
  const enableAliasResolution =
    strict ? false : (userConfig?.paramBinding?.enableAliasResolution ?? true);
  return {
    exclude: userConfig?.exclude ?? [],
    autoSubmit: userConfig?.autoSubmit ?? false,
    declarativeMode: userConfig?.declarativeMode ?? 'skip',
    paramBinding: {
      strict,
      enableAliasResolution,
    },
    execution: {
      timeoutMs: Math.max(100, userConfig?.execution?.timeoutMs ?? 15000),
    },
    overrides: userConfig?.overrides ?? {},
    preserveExisting: userConfig?.preserveExisting ?? false,
    packs: userConfig?.packs ?? [],
    debug: userConfig?.debug ?? false,
  };
}
