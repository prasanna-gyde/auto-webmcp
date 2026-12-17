/**
 * discovery.ts — Form scanning & MutationObserver for SPA support
 */

import { ResolvedConfig } from './config.js';
import { debugLog } from './log.js';
import { getActivePacks, sanitizeValues } from './sensitive.js';
import { analyzeForm, analyzeOrphanInputGroup, ToolAnnotations } from './analyzer.js';
import {
  registerFormTool,
  unregisterFormTool,
  isWebMCPSupported,
  getAllRegisteredTools,
  getRegisteredToolName,
  registerToolDefinition,
  unregisterToolDefinition,
  waitForToolsUntil,
  dispatchModelContextEvent,
  WebMCPTool,
} from './registry.js';
import {
  buildExecuteHandler,
  attachDeclarativeAugmentation,
  fillElement,
  fillComboboxButton,
  fillLookupInput,
  StructuredExecuteData,
} from './interceptor.js';
import { ARIA_ROLES_TO_SCAN, JsonSchema } from './schema.js';

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------

export type FormLifecycleEvent = CustomEvent<{
  form: HTMLFormElement;
  toolName: string;
}>;

function emit(type: 'form:registered' | 'form:unregistered', form: HTMLFormElement, toolName: string): void {
  window.dispatchEvent(
    new CustomEvent(type, { detail: { form, toolName } }) as FormLifecycleEvent,
  );
}

// ---------------------------------------------------------------------------
// Registration helpers
// ---------------------------------------------------------------------------

/** Check whether a form should be excluded per config */
function isExcluded(form: HTMLFormElement, config: ResolvedConfig): boolean {
  // Skip forms with data-no-webmcp
  if (form.dataset['noWebmcp'] !== undefined) return true;
  // Skip per config exclude list
  for (const selector of config.exclude) {
    try {
      if (form.matches(selector)) return true;
    } catch {
      // invalid selector — ignore
    }
  }
  return false;
}

function withNumericSuffix(baseName: string, n: number): string {
  const suffix = `_${n}`;
  return `${baseName.slice(0, Math.max(1, 64 - suffix.length))}${suffix}`;
}

function getUsedToolNames(excludeForm?: HTMLFormElement): Set<string> {
  const names = new Set<string>(registeredOrphanToolNames);
  for (const { form, name } of getAllRegisteredTools()) {
    if (excludeForm && form === excludeForm) continue;
    names.add(name);
  }
  return names;
}

function ensureUniqueToolName(baseName: string, excludeForm?: HTMLFormElement): string {
  const used = getUsedToolNames(excludeForm);
  if (!used.has(baseName)) return baseName;
  let i = 2;
  let candidate = withNumericSuffix(baseName, i);
  while (used.has(candidate)) {
    i++;
    candidate = withNumericSuffix(baseName, i);
  }
  return candidate;
}

function hasNativeDeclarativeTool(form: HTMLFormElement): boolean {
  return form.getAttribute('toolname')?.trim().length ? true : false;
}

async function registerForm(form: HTMLFormElement, config: ResolvedConfig): Promise<void> {
  if (isExcluded(form, config)) return;
  const previousName = getRegisteredToolName(form);

  if (hasNativeDeclarativeTool(form) && config.declarativeMode !== 'force') {
    if (previousName) {
      await unregisterFormTool(form);
    }
    if (config.declarativeMode === 'augment') {
      const metadata = analyzeForm(form, undefined, getActivePacks(config.packs));
      attachDeclarativeAugmentation(form, metadata);
      if (config.debug) {
        warnFormCompliance(form, metadata.name, metadata.annotations);
        if (metadata.sensitive && metadata.sensitive.blocked.length > 0) {
          const labels = metadata.sensitive.blocked.map((b) => b.label).join(', ');
          console.warn(
            `[auto-webmcp] Native declarative form "${metadata.name}" contains sensitive fields (${labels}). Chrome's declarative engine does not auto-exclude them; consider Permissions-Policy: tools=() or removing toolname.`,
          );
        }
        debugLog(`[auto-webmcp] Augmented native declarative form: ${metadata.name}`);
      }
    } else if (config.debug) {
      const mode = config.declarativeMode;
      debugLog(`[auto-webmcp] Skipping imperative registration for native declarative form (mode=${mode})`);
    }
    return;
  }

  // Find matching override (first matching selector wins)
  let override;
  for (const [selector, ovr] of Object.entries(config.overrides)) {
    try {
      if (form.matches(selector)) {
        override = ovr;
        break;
      }
    } catch {
      // invalid selector
    }
  }

  const metadata = analyzeForm(form, override, getActivePacks(config.packs));
  const resolvedName = ensureUniqueToolName(metadata.name, form);
  if (resolvedName !== metadata.name && config.debug) {
    console.warn(`[auto-webmcp] tool name collision: "${metadata.name}" renamed to "${resolvedName}"`);
  }
  metadata.name = resolvedName;

  if (config.debug) {
    warnToolQuality(metadata.name, metadata.description, metadata.inputSchema);
    warnFormCompliance(form, metadata.name, metadata.annotations);
  }

  const execute = buildExecuteHandler(form, config, metadata.name, metadata);

  await registerFormTool(form, metadata, execute, config.debug);
  registeredForms.add(form);
  registeredFormCount++;

  // Expose the submit button reference so background.js can click it via
  // direct DOM reference instead of relying on CSS selector matching.
  const formSubmitBtn = form.querySelector<HTMLButtonElement | HTMLInputElement>(
    '[type="submit"], button[data-variant="primary"], button:not([type])',
  ) ?? null;
  const pendingBtns = ((window as unknown as Record<string, unknown>)['__pendingSubmitBtns'] ??= {}) as Record<string, Element | null>;
  if (previousName && previousName !== metadata.name) {
    delete pendingBtns[previousName];
  }
  pendingBtns[metadata.name] = formSubmitBtn;

  if (config.debug) {
    debugLog(`[auto-webmcp] Registered: ${metadata.name}`, metadata);
  }

  emit('form:registered', form, metadata.name);
}

async function unregisterForm(form: HTMLFormElement, config: ResolvedConfig): Promise<void> {
  const name = getRegisteredToolName(form);
  if (!name) return;

  await unregisterFormTool(form);
  registeredForms.delete(form);
  const pendingBtns = (window as unknown as Record<string, unknown>)['__pendingSubmitBtns'] as Record<string, Element | null> | undefined;
  if (pendingBtns) delete pendingBtns[name];

  if (config.debug) {
    debugLog(`[auto-webmcp] Unregistered: ${name}`);
  }

  emit('form:unregistered', form, name);
}

// ---------------------------------------------------------------------------
// MutationObserver
// ---------------------------------------------------------------------------

let observer: MutationObserver | null = null;

/** Set of currently registered forms, used to detect lazy-rendered child inputs. */
const registeredForms = new WeakSet<HTMLFormElement>();

/** Count of forms registered in the current discovery session. Reset on each startDiscovery call. */
let registeredFormCount = 0;

/** Debounce timers for re-analysis when inputs are added to existing forms. */
const reAnalysisTimers = new Map<HTMLFormElement, ReturnType<typeof setTimeout>>();
const RE_ANALYSIS_DEBOUNCE_MS = 300;

/**
 * Debounce timer for re-running scanOrphanInputs when the DOM gains new
 * orphan-eligible elements (e.g. Salesforce Lightning modals, SPA dialogs).
 * Stored at module scope so the timer persists across observer callbacks.
 */
let orphanRescanTimer: ReturnType<typeof setTimeout> | null = null;
const ORPHAN_RESCAN_DEBOUNCE_MS = 500;

/**
 * Secondary delayed rescan timer for complex SPAs (e.g. Salesforce Lightning)
 * where custom elements render their shadow DOM asynchronously, meaning the
 * 500ms debounce fires before all fields are ready.
 */
let orphanRescanDelayedTimer: ReturnType<typeof setTimeout> | null = null;
const ORPHAN_RESCAN_DELAYED_MS = 2000;

/** Names of already-registered orphan tools. Prevents double-registration when
 * the observer fires multiple times for the same modal opening. */
const registeredOrphanToolNames = new Set<string>();
/** Abort controllers for orphan tool registrations, keyed by tool name. */
const orphanToolControllers = new Map<string, AbortController>();

function scheduleOrphanRescan(config: ResolvedConfig): void {
  if (orphanRescanTimer) clearTimeout(orphanRescanTimer);
  orphanRescanTimer = setTimeout(() => {
    orphanRescanTimer = null;
    void scanOrphanInputs(config);
  }, ORPHAN_RESCAN_DEBOUNCE_MS);
}

/**
 * Schedule a second, longer-delayed orphan rescan for custom elements that
 * render their shadow DOM asynchronously (e.g. Salesforce Lightning Web Components
 * populate their shadow roots after connectedCallback, which can take 1-2s).
 */
function scheduleOrphanRescanDelayed(config: ResolvedConfig): void {
  if (orphanRescanDelayedTimer) clearTimeout(orphanRescanDelayedTimer);
  orphanRescanDelayedTimer = setTimeout(() => {
    orphanRescanDelayedTimer = null;
    void scanOrphanInputs(config);
  }, ORPHAN_RESCAN_DELAYED_MS);
}

/** Returns true if node is (or contains) an input-like or ARIA-role element. */
function isInterestingNode(node: Element): boolean {
  const tag = node.tagName.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
  // Custom elements (e.g. Salesforce LWC: lightning-input, lightning-record-edit-form)
  // render their inputs inside shadow DOM which querySelectorAll() cannot pierce.
  // Treat any custom element as potentially interesting so we schedule a shadow rescan.
  if (tag.includes('-')) return true;
  const role = node.getAttribute('role');
  if (role && (ARIA_ROLES_TO_SCAN as readonly string[]).includes(role)) return true;
  if (node.querySelector('input, textarea, select')) return true;
  for (const r of ARIA_ROLES_TO_SCAN) {
    if (node.querySelector(`[role="${r}"]`)) return true;
  }
  return false;
}

function scheduleReAnalysis(form: HTMLFormElement, config: ResolvedConfig): void {
  const existing = reAnalysisTimers.get(form);
  if (existing) clearTimeout(existing);
  reAnalysisTimers.set(
    form,
    setTimeout(() => {
      reAnalysisTimers.delete(form);
      void registerForm(form, config);
    }, RE_ANALYSIS_DEBOUNCE_MS),
  );
}

function scheduleFormReAnalysisById(formId: string, config: ResolvedConfig): void {
  const owner = document.getElementById(formId);
  if (owner instanceof HTMLFormElement && registeredForms.has(owner)) {
    scheduleReAnalysis(owner, config);
  }
}

function resolveOwnerForm(el: Element): HTMLFormElement | null {
  const closest = el.closest('form');
  if (closest instanceof HTMLFormElement) return closest;
  const explicitOwner = (el as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | HTMLButtonElement).form;
  if (explicitOwner instanceof HTMLFormElement) return explicitOwner;
  const formId = el.getAttribute('form');
  if (formId) {
    const byId = document.getElementById(formId);
    if (byId instanceof HTMLFormElement) return byId;
  }
  return null;
}

function startObserver(config: ResolvedConfig): void {
  if (observer) return;

  observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      if (mutation.type === 'attributes' && mutation.target instanceof Element) {
        const target = mutation.target;
        const ownerForm = resolveOwnerForm(target);
        if (ownerForm && registeredForms.has(ownerForm)) {
          scheduleReAnalysis(ownerForm, config);
        } else if (target instanceof HTMLFormElement) {
          void registerForm(target, config);
        } else if (isInterestingNode(target) && !target.closest('form')) {
          scheduleOrphanRescan(config);
        }

        if (mutation.attributeName === 'form' && mutation.oldValue) {
          scheduleFormReAnalysisById(mutation.oldValue, config);
        }
        continue;
      }

      for (const node of mutation.addedNodes) {
        if (!(node instanceof Element)) continue;

        if (node instanceof HTMLFormElement) {
          void registerForm(node, config);
          continue;
        }

        // Newly added child inside an already-registered form?
        const parentForm = node.closest('form');
        if (parentForm instanceof HTMLFormElement && registeredForms.has(parentForm) && isInterestingNode(node)) {
          scheduleReAnalysis(parentForm, config);
        }

        // New forms nested inside the added subtree
        for (const form of Array.from(node.querySelectorAll<HTMLFormElement>('form'))) {
          void registerForm(form, config);
        }

        // If the added node contains inputs that are NOT inside any <form>,
        // schedule a debounced orphan re-scan. This covers SPAs like Salesforce
        // Lightning where a modal with inputs is injected after initial page load.
        if (isInterestingNode(node) && !node.closest('form')) {
          scheduleOrphanRescan(config);
          // Custom elements (tag names with hyphens, e.g. lightning-record-edit-form)
          // populate their shadow DOM asynchronously after connectedCallback.
          // Fire a second scan at 2s to catch fields that weren't ready at 500ms.
          if (node.tagName.toLowerCase().includes('-')) {
            scheduleOrphanRescanDelayed(config);
          }
        }
      }

      for (const node of mutation.removedNodes) {
        if (!(node instanceof Element)) continue;

        const forms = node instanceof HTMLFormElement
          ? [node]
          : Array.from(node.querySelectorAll<HTMLFormElement>('form'));

        for (const form of forms) {
          void unregisterForm(form, config);
        }
      }
    }
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeOldValue: true,
  });
}

// ---------------------------------------------------------------------------
// SPA route change support
// ---------------------------------------------------------------------------

function listenForRouteChanges(config: ResolvedConfig): void {
  const rescan = (): void => {
    const p = scanForms(config);
    waitForToolsUntil(p);
    void p;
  };

  // Hash changes
  window.addEventListener('hashchange', rescan);

  // History API (pushState / replaceState)
  const original = {
    pushState: history.pushState.bind(history),
    replaceState: history.replaceState.bind(history),
  };

  history.pushState = function (...args) {
    original.pushState(...args);
    rescan();
  };

  history.replaceState = function (...args) {
    original.replaceState(...args);
    rescan();
  };

  window.addEventListener('popstate', rescan);
}

// ---------------------------------------------------------------------------
// Main scan
// ---------------------------------------------------------------------------

async function scanForms(config: ResolvedConfig): Promise<void> {
  const forms = Array.from(document.querySelectorAll<HTMLFormElement>('form'));
  await Promise.allSettled(forms.map((form) => registerForm(form, config)));
}

// ---------------------------------------------------------------------------
// Orphan input scanner (fallback for pages with no <form> elements)
// ---------------------------------------------------------------------------

/** Input types that are never useful to expose to agents */
const ORPHAN_EXCLUDED_TYPES = new Set([
  'password', 'hidden', 'file', 'submit', 'reset', 'button', 'image',
]);

/**
 * Recursively collect input-like elements from shadow roots throughout the document.
 * Returns an array of `{ el, shadowHost }` pairs where `shadowHost` is the outermost
 * shadow-host element that lives in the regular (non-shadow) DOM. This is used as
 * the anchor for grouping inputs by their nearest submit button.
 *
 * This covers Salesforce Lightning Web Components where fields like `lightning-input`
 * render a native `<input>` inside nested shadow roots invisible to querySelectorAll().
 */
function collectShadowOrphanInputs(
  root: Element | ShadowRoot,
  outerHost: Element | null,
  visited = new Set<Element | ShadowRoot>(),
): Array<{ el: HTMLElement; shadowHost: Element }> {
  if (visited.has(root)) return [];
  visited.add(root);

  const results: Array<{ el: HTMLElement; shadowHost: Element }> = [];

  for (const el of Array.from(root.querySelectorAll('*'))) {
    const sr = el.shadowRoot;
    if (!sr) continue;

    // The outermost host in the regular DOM is the first element that has a
    // shadow root encountered while walking from the document root.
    const host = outerHost ?? el;
    results.push(...collectShadowOrphanInputs(sr, host, visited));
  }

  // Collect inputs directly inside this shadow root level.
  if (root instanceof ShadowRoot) {
    const selector =
      'input, textarea, select, ' +
      '[role="textbox"]:not(input):not(textarea), ' +
      '[role="searchbox"]:not(input):not(textarea), ' +
      'button[role="combobox"]';
    for (const el of Array.from(root.querySelectorAll<HTMLElement>(selector))) {
      if (el instanceof HTMLInputElement && ORPHAN_EXCLUDED_TYPES.has(el.type.toLowerCase())) continue;
      // Skip if the element is inside a <form> within this shadow root.
      if (el.closest('form')) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      if (outerHost) {
        results.push({ el, shadowHost: outerHost });
      }
    }
  }

  return results;
}

/**
 * Find all visible form controls that are NOT inside a <form> element,
 * group them by their nearest ancestor that also contains a submit button,
 * and register each group as a WebMCP tool.
 *
 * This covers common patterns on landing pages and Ghost blogs where the
 * subscribe/search UI is built from plain inputs + buttons without a <form> tag.
 */
async function scanOrphanInputs(config: ResolvedConfig): Promise<void> {
  if (!isWebMCPSupported()) return;

  // Matches enabled submit buttons: traditional [type="submit"] plus primary-variant buttons
  // used by React design systems (GitHub/Primer: data-variant="primary") that use type="button"
  // with JavaScript click handlers instead of native form submission.
  const SUBMIT_BTN_SELECTOR = '[type="submit"]:not([disabled]), button[data-variant="primary"]:not([disabled])';
  // Includes disabled variants — used only to identify which container is the "form group".
  // Many sites (GitHub) start with the submit button disabled until fields are filled.
  const SUBMIT_BTN_GROUPING_SELECTOR = '[type="submit"], button[data-variant="primary"]';
  const SUBMIT_TEXT_RE = /subscribe|submit|sign[\s-]?up|send|join|go|search|post|tweet|publish|save/i;

  // Collect visible inputs that are not inside a <form>.
  // Includes native controls AND ARIA textbox/contenteditable elements (e.g. Twitter/X
  // compose box uses role="textbox" on a contenteditable div, not a native <textarea>).
  const orphanInputs = (Array.from(
    document.querySelectorAll(
      'input:not(form input), textarea:not(form textarea), select:not(form select), ' +
      '[role="textbox"]:not(form [role="textbox"]):not(input):not(textarea), ' +
      '[role="searchbox"]:not(form [role="searchbox"]):not(input):not(textarea), ' +
      '[contenteditable="true"]:not(form [contenteditable="true"]):not(input):not(textarea), ' +
      // button[role="combobox"] covers JS-powered dropdowns (Salesforce Lightning Stage/Type/Lead Source,
      // Atlaskit Select) where a <button> opens a listbox instead of a native <select>.
      'button[role="combobox"]:not(form button[role="combobox"])',
    ),
  ) as Array<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | HTMLElement>).filter((el) => {
    if (el instanceof HTMLInputElement && ORPHAN_EXCLUDED_TYPES.has(el.type.toLowerCase())) {
      debugLog(`[auto-webmcp] orphan: skipping excluded type "${el.type}" (name="${el.name}" id="${el.id}")`);
      return false;
    }
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) {
      debugLog(`[auto-webmcp] orphan: skipping invisible input (name="${(el as HTMLElement & { name?: string }).name}" id="${el.id}")`);
      return false;
    }
    return true;
  });

  // Also collect inputs buried inside shadow DOM (e.g. Salesforce LWC lightning-input components).
  const shadowOrphans = collectShadowOrphanInputs(document.body, null);
  debugLog(`[auto-webmcp] orphan: found ${orphanInputs.length} light-DOM + ${shadowOrphans.length} shadow-DOM orphan inputs`);

  if (orphanInputs.length === 0 && shadowOrphans.length === 0) return;

  // Group inputs by the nearest ancestor that also contains a submit button.
  // Walk up from each input until we find a container with a submit-like button.
  const groups = new Map<Element, Array<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | HTMLElement>>();

  for (const input of orphanInputs) {
    let container: Element | null = input.parentElement;
    let foundContainer: Element = input.parentElement ?? document.body;

    while (container && container !== document.body) {
      const hasSubmitBtn =
        container.querySelector(SUBMIT_BTN_GROUPING_SELECTOR) !== null ||
        Array.from(container.querySelectorAll('button')).some(
          (b) => SUBMIT_TEXT_RE.test(b.textContent ?? ''),
        );
      if (hasSubmitBtn) {
        foundContainer = container;
        break;
      }
      container = container.parentElement;
    }

    debugLog(`[auto-webmcp] orphan: input (name="${(input as HTMLElement & { name?: string }).name}" id="${input.id}") grouped into container`, foundContainer);
    if (!groups.has(foundContainer)) groups.set(foundContainer, []);
    groups.get(foundContainer)!.push(input);
  }

  // Group shadow DOM inputs by walking up from their outermost shadow host.
  for (const { el, shadowHost } of shadowOrphans) {
    let container: Element | null = shadowHost.parentElement;
    let foundContainer: Element = shadowHost.parentElement ?? document.body;

    while (container && container !== document.body) {
      const hasSubmitBtn =
        container.querySelector(SUBMIT_BTN_GROUPING_SELECTOR) !== null ||
        Array.from(container.querySelectorAll('button')).some(
          (b) => SUBMIT_TEXT_RE.test(b.textContent ?? ''),
        );
      if (hasSubmitBtn) {
        foundContainer = container;
        break;
      }
      container = container.parentElement;
    }

    debugLog(`[auto-webmcp] orphan (shadow): input (id="${el.id}") via host <${shadowHost.tagName.toLowerCase()}> grouped into container`, foundContainer);
    if (!groups.has(foundContainer)) groups.set(foundContainer, []);
    groups.get(foundContainer)!.push(el);
  }

  debugLog(`[auto-webmcp] orphan: ${groups.size} group(s) found`);

  for (const [container, inputs] of groups) {
    // Pick the last visible submit button within the container (same logic as
    // handleCallTool in background.js: primary action is always the last one).
    const allCandidates = Array.from(
      container.querySelectorAll<HTMLButtonElement | HTMLInputElement>(SUBMIT_BTN_SELECTOR),
    ).filter((b) => {
      const r = b.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });

    let submitBtn: HTMLButtonElement | HTMLInputElement | null =
      (allCandidates[allCandidates.length - 1] as HTMLButtonElement | HTMLInputElement) ?? null;

    // Fallback 1: disabled [type="submit"] buttons in the container.
    // Many sites (GitHub new-issue form) start with the submit button disabled until
    // required fields are filled. Use the disabled button as the reference for tool
    // naming; the execute handler will poll for it to become enabled before clicking.
    if (!submitBtn) {
      const disabledCandidates = Array.from(
        container.querySelectorAll<HTMLButtonElement | HTMLInputElement>(SUBMIT_BTN_GROUPING_SELECTOR),
      ).filter((b) => {
        const r = b.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && (b as HTMLButtonElement).disabled;
      });
      submitBtn = (disabledCandidates[disabledCandidates.length - 1] as HTMLButtonElement | HTMLInputElement) ?? null;
      if (submitBtn) debugLog(`[auto-webmcp] orphan: using disabled submit button as reference: "${submitBtn.textContent?.trim()}"`);
    }

    // Fallback 2: any visible button with submit-like text WITHIN the container.
    // Catches React-style buttons (Twitter "Post", LinkedIn "Share") that use
    // type="button" with no variant class, scoped to the container so we don't
    // pick up unrelated buttons elsewhere on the page (e.g. sidebar).
    // Also includes [role="button"] to cover div/span-based buttons (Gmail Send).
    if (!submitBtn) {
      const containerBtns = Array.from(
        container.querySelectorAll<HTMLElement>('button, [role="button"]'),
      ).filter((b) => {
        const r = b.getBoundingClientRect();
        return r.width > 0 && r.height > 0 &&
          !(b as HTMLButtonElement).disabled &&
          b.getAttribute('aria-disabled') !== 'true' &&
          SUBMIT_TEXT_RE.test(b.textContent ?? '');
      });
      submitBtn = (containerBtns[containerBtns.length - 1] as HTMLButtonElement | null) ?? null;
      if (submitBtn) debugLog(`[auto-webmcp] orphan: using text-matched button in container: "${submitBtn.textContent?.trim()}"`);
    }

    // Fallback 3: nearest dialog/modal ancestor — catches buttons like LinkedIn's
    // "Post" that sit outside the input container but inside the same dialog.
    // Two-pass: first try ANY disabled button (HTML disabled OR aria-disabled) that
    // matches the submit keyword. Disabled buttons in compose dialogs are almost
    // always the real submit button waiting for content, not settings/config buttons
    // (which are always enabled). If no disabled ones, fall back to enabled buttons.
    if (!submitBtn) {
      const dialog = container.closest('[role="dialog"], [aria-modal="true"]');
      if (dialog) {
        const allDialogBtns = Array.from(
          dialog.querySelectorAll<HTMLElement>('button, [role="button"]'),
        ).filter((b) => {
          const r = b.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && SUBMIT_TEXT_RE.test(b.textContent ?? '');
        });
        debugLog(`[auto-webmcp] orphan: dialog buttons matching submit text:`,
          allDialogBtns.map(b => `"${b.textContent?.trim().slice(0, 30)}" disabled=${(b as HTMLButtonElement).disabled} aria-disabled=${b.getAttribute('aria-disabled')}`));
        // Pass 1: any form of disabled (HTML or ARIA) — real submit button waiting for input
        const disabledBtns = allDialogBtns.filter(
          (b) => (b as HTMLButtonElement).disabled || b.getAttribute('aria-disabled') === 'true',
        );
        // Pass 2: enabled buttons — settings/config buttons are always enabled
        const enabledBtns = allDialogBtns.filter(
          (b) => !(b as HTMLButtonElement).disabled && b.getAttribute('aria-disabled') !== 'true',
        );
        const dialogBtns = disabledBtns.length > 0 ? disabledBtns : enabledBtns;
        submitBtn = (dialogBtns[dialogBtns.length - 1] as HTMLButtonElement | null) ?? null;
        if (submitBtn) debugLog(`[auto-webmcp] orphan: using text-matched button in dialog: "${submitBtn.textContent?.trim().slice(0, 40)}" disabled=${(submitBtn as HTMLButtonElement).disabled} aria-disabled=${submitBtn.getAttribute('aria-disabled')}`);
      }
    }

    // Fallback 4: nearest button with submit-like text anywhere on the page.
    // Includes [role="button"] for div/span-based buttons (Gmail, Outlook, etc.).
    if (!submitBtn) {
      const pageBtns = Array.from(
        document.querySelectorAll<HTMLElement>('button, [role="button"]'),
      ).filter((b) => {
        const r = b.getBoundingClientRect();
        return r.width > 0 && r.height > 0 &&
          b.getAttribute('aria-disabled') !== 'true' &&
          SUBMIT_TEXT_RE.test(b.textContent ?? '');
      });
      submitBtn = (pageBtns[pageBtns.length - 1] as HTMLButtonElement | null) ?? null;
      if (submitBtn) debugLog(`[auto-webmcp] orphan: using page-wide fallback submit button: "${submitBtn.textContent?.trim()}"`);
    }

    debugLog(`[auto-webmcp] orphan: submit button for group:`, submitBtn ? `"${submitBtn.textContent?.trim()}" disabled=${(submitBtn as HTMLButtonElement).disabled}` : 'none');

    const metadata = analyzeOrphanInputGroup(container, inputs, submitBtn, getActivePacks(config.packs));
    // Same orphan group can be discovered repeatedly; skip duplicates by base name.
    if (registeredOrphanToolNames.has(metadata.name)) {
      debugLog(`[auto-webmcp] orphan: "${metadata.name}" already registered, skipping`);
      continue;
    }
    const orphanName = ensureUniqueToolName(metadata.name);
    if (orphanName !== metadata.name && config.debug) {
      console.warn(`[auto-webmcp] orphan tool name collision: "${metadata.name}" renamed to "${orphanName}"`);
    }
    metadata.name = orphanName;
    debugLog(`[auto-webmcp] orphan: tool="${metadata.name}" schema keys:`, Object.keys(metadata.inputSchema.properties));

    // Build key → element pairs for the execute handler
    const inputPairs: Array<{ key: string; el: HTMLElement }> = [];
    const schemaProps = metadata.inputSchema.properties;
    // Auto-generated IDs (React: _r_1_, _r_c_) are not meaningful schema keys.
    // Skip them so aria-label or placeholder can provide a better key.
    const AUTO_ID_RE = /^_r_[0-9a-z]+_$/i;
    for (const el of inputs) {
      const id = el.id && !AUTO_ID_RE.test(el.id) ? el.id : null;
      // Use getAttribute for name/placeholder so this works for both native controls
      // and ARIA/contenteditable elements (which lack .name and .placeholder properties).
      const key =
        (el as HTMLInputElement).name ||
        el.getAttribute('name') ||
        (el as HTMLElement).dataset['webmcpName'] ||
        id ||
        el.getAttribute('aria-label') ||
        el.getAttribute('placeholder') ||
        null;
      const safeKey = key
        ? key.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 64)
        : null;
      const matched = !!(safeKey && schemaProps[safeKey]);
      debugLog(`[auto-webmcp] orphan: field (name="${(el as HTMLInputElement).name ?? ''}" id="${el.id}") rawKey="${key}" safeKey="${safeKey}" matched=${matched}`);
      if (matched) {
        inputPairs.push({ key: safeKey!, el });
      }
    }

    debugLog(`[auto-webmcp] orphan: ${inputPairs.length}/${inputs.length} input(s) mapped to schema keys`);

    if (inputPairs.length === 0) {
      debugLog(`[auto-webmcp] orphan: skipping group "${metadata.name}" — no inputs mapped to schema keys`);
      continue;
    }

    const toolName = metadata.name;
    const exposedKeys = new Set(Object.keys(schemaProps));
    const blockedLabels = metadata.sensitive?.blocked.map((b) => b.label) ?? [];
    const buildOrphanResult = (
      summary: string,
      status: StructuredExecuteData['status'],
      filled: Record<string, unknown>,
      skipped: string[] = [],
    ): { content: Array<{ type: 'text'; text: string }> } => {
      const sanitized = sanitizeValues(filled, exposedKeys, metadata.sensitive);
      const structured: StructuredExecuteData = {
        status,
        filled_fields: sanitized,
        skipped_fields: skipped,
        missing_required: [],
        warnings: skipped.map((field) => ({
          field,
          type: 'not_filled' as const,
          message: `"${field}" could not be filled (no matching option)`,
        })),
        ...(blockedLabels.length > 0 && { requires_user: blockedLabels }),
      };
      return {
        content: [
          { type: 'text', text: summary },
          { type: 'text', text: JSON.stringify(structured) },
        ],
      };
    };

    const execute = async (
      params: Record<string, unknown>,
      options?: unknown,
    ): Promise<{ content: Array<{ type: 'text'; text: string }> }> => {
      const execOptions = (options ?? undefined) as { signal?: AbortSignal } | undefined;
      const signal = execOptions?.signal instanceof AbortSignal ? execOptions.signal : undefined;
      if (signal?.aborted) {
        dispatchModelContextEvent('toolcancel', toolName);
        return buildOrphanResult(`Cancelled "${toolName}": aborted by the agent.`, 'cancelled', {});
      }

      debugLog(`[auto-webmcp] orphan execute: tool="${toolName}" params=`, params);
      debugLog(`[auto-webmcp] orphan execute: inputPairs=`, inputPairs.map(p => p.key));

      const notFilled: string[] = [];
      const filledValues: Record<string, unknown> = {};

      for (const { key, el } of inputPairs) {
        if (signal?.aborted) {
          dispatchModelContextEvent('toolcancel', toolName);
          return buildOrphanResult(`Cancelled "${toolName}": aborted by the agent.`, 'cancelled', filledValues, notFilled);
        }
        if (params[key] !== undefined) {
          debugLog(`[auto-webmcp] orphan execute: filling key="${key}" value=`, params[key], 'element=', el);
          // input[role="combobox"] with autocomplete (Salesforce lookup fields): type to search,
          // wait for listbox, click the matching result.
          if (
            el.getAttribute('role') === 'combobox' &&
            el.tagName.toLowerCase() === 'input' &&
            (el.getAttribute('aria-autocomplete') === 'list' || el.getAttribute('aria-haspopup') === 'listbox')
          ) {
            const filled = await fillLookupInput(el, params[key]);
            if (!filled) notFilled.push(key);
            else filledValues[key] = params[key];
          // button[role="combobox"] (Salesforce Lightning Stage, Atlaskit) requires async fill:
          // click to open listbox, wait for options to render, click the matching option.
          } else if (el.getAttribute('role') === 'combobox' && el.tagName.toLowerCase() === 'button') {
            const filled = await fillComboboxButton(el, params[key]);
            if (!filled) notFilled.push(key);
            else filledValues[key] = params[key];
          } else {
            fillElement(el, params[key]);
            filledValues[key] = params[key];
          }
          debugLog(`[auto-webmcp] orphan execute: after fill, element value=`, (el as HTMLInputElement).value);
        } else {
          debugLog(`[auto-webmcp] orphan execute: key="${key}" not in params, skipping`);
        }
      }
      dispatchModelContextEvent('toolactivated', toolName);

      const shouldAutoSubmit =
        config.autoSubmit ||
        !!submitBtn?.hasAttribute('toolautosubmit') ||
        (submitBtn instanceof HTMLElement && submitBtn.dataset['webmcpAutosubmit'] !== undefined) ||
        container.hasAttribute('toolautosubmit') ||
        (container instanceof HTMLElement && container.dataset['webmcpAutosubmit'] !== undefined);

      if (!shouldAutoSubmit) {
        const issueText = notFilled.length > 0
          ? ` Could not fill: ${notFilled.map((f) => `"${f}" (no matching option)`).join(', ')}.`
          : '';
        const readyText = notFilled.length > 0
          ? `Fields partially filled.${issueText} Review in browser, then click Save.`
          : 'Fields filled. Ready to submit.';
        debugLog(`[auto-webmcp] orphan execute: autoSubmit=false, returning without clicking submit`);
        return buildOrphanResult(readyText, 'awaiting_user_action', filledValues, notFilled);
      }

      // Find the enabled submit button to click.
      // Priority: captured submitBtn reference (still in DOM + enabled) → selector poll (React/Vue
      // enable-on-valid pattern) → text-matched button (Salesforce type="button" Save, Gmail Send).
      debugLog(`[auto-webmcp] orphan execute: resolving submit button (up to 2s)...`);
      let btn: HTMLButtonElement | HTMLInputElement | HTMLElement | null = null;

      // Check the captured reference first (avoids 2s timeout for always-enabled buttons like Salesforce Save).
      if (submitBtn && document.contains(submitBtn)) {
        const isEnabled = !(submitBtn as HTMLButtonElement).disabled &&
          submitBtn.getAttribute('aria-disabled') !== 'true';
        const r = submitBtn.getBoundingClientRect();
        if (isEnabled && r.width > 0 && r.height > 0) {
          btn = submitBtn;
          debugLog(`[auto-webmcp] orphan execute: using captured submit button "${btn.textContent?.trim()}"`);
        }
      }

      if (!btn) {
        // Poll for a [type="submit"] or primary-variant button to become enabled
        // (handles React/Vue re-renders that enable the button after field validation).
        const deadline = Date.now() + 2000;
        while (Date.now() < deadline) {
          const candidates = Array.from(
            container.querySelectorAll<HTMLButtonElement | HTMLInputElement>(SUBMIT_BTN_SELECTOR),
          ).filter((b) => {
            const r = b.getBoundingClientRect();
            return r.width > 0 && r.height > 0;
          });
          const last = candidates[candidates.length - 1] ?? null;
          if (last) { btn = last; break; }
          await new Promise<void>((r) => setTimeout(r, 100));
        }
      }

      // Final fallback: any enabled text-matched button in the container or page.
      if (!btn) {
        const textBtns = Array.from(
          (container !== document.body ? container : document).querySelectorAll<HTMLElement>('button, [role="button"]'),
        ).filter((b) => {
          const r = b.getBoundingClientRect();
          return r.width > 0 && r.height > 0 &&
            !(b as HTMLButtonElement).disabled &&
            b.getAttribute('aria-disabled') !== 'true' &&
            SUBMIT_TEXT_RE.test(b.textContent ?? '');
        });
        btn = textBtns[textBtns.length - 1] ?? null;
        if (btn) debugLog(`[auto-webmcp] orphan execute: using text-matched fallback button "${btn.textContent?.trim()}"`);
      }

      if (!btn) {
        console.warn(`[auto-webmcp] orphan execute: submit button still disabled after 2s`);
        return buildOrphanResult(
          'Fields filled but the submit button is still disabled. The page may require additional input before submitting.',
          'blocked_invalid',
          filledValues,
          notFilled,
        );
      }

      if (signal?.aborted) {
        dispatchModelContextEvent('toolcancel', toolName);
        return buildOrphanResult(`Cancelled "${toolName}": aborted by the agent.`, 'cancelled', filledValues, notFilled);
      }

      debugLog(`[auto-webmcp] orphan execute: clicking submit button "${(btn as HTMLElement).textContent?.trim()}"`);
      (btn as HTMLElement).click();
      return buildOrphanResult(
        'Fields filled and form submitted.',
        notFilled.length > 0 ? 'partial' : 'success',
        filledValues,
        notFilled,
      );
    };

    try {
      const toolDef: WebMCPTool = {
        name: metadata.name,
        description: metadata.description,
        inputSchema: metadata.inputSchema,
        execute,
      };
      if (metadata.title) toolDef.title = metadata.title;
      if (metadata.annotations && Object.keys(metadata.annotations).length > 0) {
        toolDef.annotations = metadata.annotations;
      }
      const controller = await registerToolDefinition(toolDef, config.debug);
      if (!controller) continue;
      orphanToolControllers.set(metadata.name, controller);
      registeredOrphanToolNames.add(metadata.name);
      // Expose the submit button reference so background.js can click it via CDP.
      // GitHub and other React apps use type="button" (not type="submit"), so
      // background.js cannot find the button by selector alone.
      const pendingBtns = ((window as unknown as Record<string, unknown>)['__pendingSubmitBtns'] ??= {}) as Record<string, Element | null>;
      pendingBtns[metadata.name] = submitBtn;
      if (config.debug) {
        debugLog(`[auto-webmcp] Orphan tool registered: ${metadata.name}`, metadata);
      }
    } catch {
      // Best-effort
    }
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/** Chrome's recommended character budgets (developer.chrome.com/docs/ai/webmcp/secure-tools). */
const BUDGET = { name: 30, description: 500, paramName: 30, paramDescription: 150 };

function warnToolQuality(name: string, description: string, schema?: JsonSchema): void {
  if (name.length > BUDGET.name) {
    console.warn(`[auto-webmcp] Tool "${name}" name exceeds ${BUDGET.name} characters.`);
  }
  if (description.length > BUDGET.description) {
    console.warn(`[auto-webmcp] Tool "${name}" description is ${description.length} characters (budget ${BUDGET.description}).`);
  }
  for (const [param, prop] of Object.entries(schema?.properties ?? {})) {
    if (param.length > BUDGET.paramName) {
      console.warn(`[auto-webmcp] Tool "${name}" parameter "${param}" name exceeds ${BUDGET.paramName} characters.`);
    }
    if ((prop.description?.length ?? 0) > BUDGET.paramDescription) {
      console.warn(`[auto-webmcp] Tool "${name}" parameter "${param}" description exceeds ${BUDGET.paramDescription} characters.`);
    }
  }
  if (/^form_\d+$|^submit$|^form$/.test(name)) {
    console.warn(`[auto-webmcp] Tool "${name}" has a generic name. Consider adding a toolname or data-webmcp-name attribute.`);
  }
  if (!description || description === 'Submit form') {
    console.warn(`[auto-webmcp] Tool "${name}" has no meaningful description.`);
  }
  if (/don'?t|do not|never|avoid|not for/i.test(description)) {
    console.warn(`[auto-webmcp] Tool "${name}" description contains negative instructions. Per spec best practices, prefer positive descriptions.`);
  }
}

function warnFormCompliance(
  form: HTMLFormElement,
  toolName: string,
  annotations?: ToolAnnotations,
): void {
  if (form.querySelector('[toolparamtitle]')) {
    console.warn(
      `[auto-webmcp] Form "${toolName}" uses deprecated "toolparamtitle" (removed in Chrome 148). Use <label> or data-webmcp-title instead.`,
    );
  }
  const hasAutoSubmit =
    form.hasAttribute('toolautosubmit') || form.dataset['webmcpAutosubmit'] !== undefined;
  if (hasAutoSubmit && annotations?.consequentialHint === true) {
    console.warn(
      `[auto-webmcp] Form "${toolName}" has toolautosubmit on a consequential action. Per Chrome WebMCP best practices, omit toolautosubmit so the user can review before submitting.`,
    );
  }
}

export async function startDiscovery(config: ResolvedConfig): Promise<void> {
  const discoveryPromise = (async () => {
    if (document.readyState === 'loading') {
      await new Promise<void>((resolve) =>
        document.addEventListener('DOMContentLoaded', () => resolve(), { once: true }),
      );
    }

    registeredFormCount = 0;
    registeredOrphanToolNames.clear();
    startObserver(config);
    listenForRouteChanges(config);
    await scanForms(config);

    // Always scan for orphan inputs (inputs outside <form> elements) in addition to form-based tools.
    // Many modern SPAs (GitHub issues, Twitter compose, LinkedIn) render inputs without a <form> wrapper.
    await scanOrphanInputs(config);
  })();

  waitForToolsUntil(discoveryPromise);
  await discoveryPromise;
}

export function stopDiscovery(): void {
  observer?.disconnect();
  observer = null;
}

/** Unregister every orphan (form-less) tool registered by discovery. */
export async function unregisterOrphanTools(): Promise<void> {
  const entries = Array.from(orphanToolControllers.entries());
  orphanToolControllers.clear();
  registeredOrphanToolNames.clear();
  await Promise.all(entries.map(([name, controller]) => unregisterToolDefinition(name, controller)));
}
