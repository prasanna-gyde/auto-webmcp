/**
 * analyzer.ts: Infer tool name, description, and JSON Schema from form DOM
 */

import { JsonSchema, JsonSchemaProperty, inputTypeToSchema, collectRadioEnum, collectRadioAnyOf, collectCheckboxEnum, ARIA_ROLES_TO_SCAN, AriaRole, ariaRoleToSchema } from './schema.js';
import { debugLog } from './log.js';
import { FormOverride } from './config.js';
import {
  CountryPack,
  FieldClassification,
  SensitivePolicy,
  applyRuleToSchema,
  classifyField,
  createPolicy,
  hasSensitiveFields,
} from './sensitive.js';

export interface ToolAnnotations {
  /** WebMCP spec: the tool does not modify state. */
  readOnlyHint?: boolean;
  /** WebMCP spec: the tool performs a high-stakes action (payment, booking, deletion). */
  consequentialHint?: boolean;
  /** WebMCP spec: the tool output may contain untrusted content. */
  untrustedContentHint?: boolean;
  /** MCP hints, kept for MCP bridges. Ignored by WebMCP browsers. */
  destructiveHint?: boolean;
  idempotentHint?: boolean;
  openWorldHint?: boolean;
}

export interface ToolMetadata {
  name: string;
  /** Human-readable label for browser UIs (spec `title`). */
  title?: string;
  description: string;
  inputSchema: JsonSchema;
  annotations?: ToolAnnotations;
  /** Key → DOM element for fields not addressable by name (id-keyed or ARIA-role controls). */
  fieldElements?: Map<string, Element>;
  /** Blocked, redacted and formatted fields found by core rules and country packs. */
  sensitive?: SensitivePolicy;
}

// Track form index for fallback naming
let formIndex = 0;

/** Reset form index counter (useful in tests) */
export function resetFormIndex(): void {
  formIndex = 0;
}

/** Derive ToolMetadata from a <form> element */
export function analyzeForm(form: HTMLFormElement, override?: FormOverride, packs: CountryPack[] = []): ToolMetadata {
  const name = override?.name ?? inferToolName(form);
  const ctx: SchemaBuildContext = { packs, policy: createPolicy() };
  const { schema: inputSchema, fieldElements } = buildSchema(form, ctx);
  const annotations = inferAnnotations(form);
  applySensitiveAnnotations(annotations, ctx.policy, form);
  const description = withRequiresUser(override?.description ?? inferToolDescription(form), ctx.policy);
  const title = inferToolTitle(form);

  return { name, ...(title && { title }), description, inputSchema, annotations, fieldElements, sensitive: ctx.policy };
}

// ---------------------------------------------------------------------------
// Sensitive fields
// ---------------------------------------------------------------------------

interface SchemaBuildContext {
  packs: CountryPack[];
  policy: SensitivePolicy;
}

/**
 * Classify a field against core rules and packs. Blocked fields are recorded and
 * reported as 'blocked' so the caller leaves them out of the schema.
 */
function classifyForSchema(
  el: Element,
  key: string,
  labelText: string,
  title: string,
  ctx: SchemaBuildContext,
): FieldClassification | null | 'blocked' {
  if (el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio')) return null;
  const cls = classifyField(el, labelText, ctx.packs);
  if (cls?.action === 'block') {
    if (!ctx.policy.blocked.some((b) => b.key === key)) {
      ctx.policy.blocked.push({ key, label: title || cls.rule.label, ruleId: cls.rule.id });
    }
    return 'blocked';
  }
  return cls;
}

function applyClassification(prop: JsonSchemaProperty, key: string, cls: FieldClassification | null, ctx: SchemaBuildContext): void {
  if (!cls) return;
  applyRuleToSchema(prop, cls.rule);
  ctx.policy.rules.set(key, cls.rule);
  if (cls.action === 'redact') ctx.policy.redacted.add(key);
}

/** Forms with blocked or redacted fields are consequential unless the site says otherwise. */
function applySensitiveAnnotations(annotations: ToolAnnotations, policy: SensitivePolicy, form?: HTMLFormElement): void {
  if (!hasSensitiveFields(policy)) return;
  if (form?.dataset['webmcpConsequential'] !== undefined) return;
  annotations.consequentialHint = true;
  if (form?.dataset['webmcpReadonly'] === undefined) {
    delete annotations.readOnlyHint;
    delete annotations.idempotentHint;
  }
}

/** Tell the agent which fields the user completes, so it hands off instead of guessing. */
function withRequiresUser(description: string, policy: SensitivePolicy): string {
  if (policy.blocked.length === 0) return description;
  const labels = policy.blocked.map((b) => b.label).join(', ');
  const base = description.trim();
  const sep = /[.!?]$/.test(base) ? ' ' : '. ';
  return `${base}${sep}The user must enter: ${labels}.`;
}

function inferToolTitle(form: HTMLFormElement): string {
  const raw = form.dataset['webmcpToolTitle'] || getNearestHeadingText(form) || getSubmitButtonText(form);
  return raw.replace(/\s+/g, ' ').trim().slice(0, 60);
}

// ---------------------------------------------------------------------------
// Tool name inference
// ---------------------------------------------------------------------------

function inferToolName(form: HTMLFormElement): string {
  // 1. Native toolname attribute (spec)
  const nativeName = form.getAttribute('toolname');
  if (nativeName) return sanitizeName(nativeName);

  // 2. Explicit data attribute
  const explicit = form.dataset['webmcpName'];
  if (explicit) return sanitizeName(explicit);

  // 2. Submit button text
  const submitText = getSubmitButtonText(form);
  if (submitText) return sanitizeName(submitText);

  // 3. Nearest heading above the form
  const heading = getNearestHeadingText(form);
  if (heading) return sanitizeName(heading);

  // 4. Form id or name attribute
  if (form.id) return sanitizeName(form.id);
  if (form.name) return sanitizeName(form.name);

  // 5. Form action URL path segment
  if (form.action) {
    const segment = getLastPathSegment(form.action);
    if (segment) return sanitizeName(segment);
  }

  // 6. Fallback
  return `form_${++formIndex}`;
}

/** Chrome recommends tool names of at most 30 characters. */
const MAX_TOOL_NAME_LENGTH = 30;

function sanitizeName(raw: string): string {
  const name = raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return truncateAtWord(name, MAX_TOOL_NAME_LENGTH) || 'form';
}

function truncateAtWord(name: string, max: number): string {
  if (name.length <= max) return name;
  const cut = name.slice(0, max);
  const lastSep = cut.lastIndexOf('_');
  return (lastSep > 0 ? cut.slice(0, lastSep) : cut).replace(/_+$/, '');
}

function getSubmitButtonText(form: HTMLFormElement): string {
  const buttons = [
    ...Array.from(form.querySelectorAll<HTMLButtonElement>('button[type="submit"], button:not([type])')),
    ...Array.from(form.querySelectorAll<HTMLInputElement>('input[type="submit"]')),
  ];

  for (const btn of buttons) {
    const text =
      btn instanceof HTMLInputElement
        ? btn.value.trim()
        : btn.textContent?.trim() ?? '';
    if (text && text.length > 0 && text.length < 80) return text;
  }
  return '';
}

function getNearestHeadingText(form: HTMLFormElement): string {
  // Walk up the DOM looking for a preceding sibling or parent heading
  let node: Element | null = form;
  while (node) {
    // Check preceding siblings
    let sibling = node.previousElementSibling;
    while (sibling) {
      if (/^H[1-3]$/i.test(sibling.tagName)) {
        const text = sibling.textContent?.trim() ?? '';
        if (text) return text;
      }
      sibling = sibling.previousElementSibling;
    }
    node = node.parentElement;
    // Stop at body
    if (!node || node === document.body) break;
  }
  return '';
}

function getLastPathSegment(url: string): string {
  try {
    const parsed = new URL(url, window.location.href);
    const segments = parsed.pathname.split('/').filter(Boolean);
    return segments[segments.length - 1] ?? '';
  } catch {
    return '';
  }
}

// ---------------------------------------------------------------------------
// Tool description inference
// ---------------------------------------------------------------------------

function inferToolDescription(form: HTMLFormElement): string {
  // 1. Native tooldescription attribute (spec)
  const nativeDesc = form.getAttribute('tooldescription');
  if (nativeDesc) return nativeDesc.trim();

  // 2. Explicit data attribute
  const explicit = form.dataset['webmcpDescription'];
  if (explicit) return explicit.trim();

  // 2. <legend> inside the form
  const legend = form.querySelector('legend');
  if (legend?.textContent?.trim()) return legend.textContent.trim();

  // 3. aria-label on the form
  const ariaLabel = form.getAttribute('aria-label');
  if (ariaLabel?.trim()) return ariaLabel.trim();

  // 4. aria-describedby
  const describedById = form.getAttribute('aria-describedby');
  if (describedById) {
    const descEl = document.getElementById(describedById);
    if (descEl?.textContent?.trim()) return descEl.textContent.trim();
  }

  // 5. Combine nearest heading + page title
  const heading = getNearestHeadingText(form);
  const pageTitle = document.title?.trim();
  if (heading && pageTitle) return `${heading}: ${pageTitle}`;
  if (heading) return heading;
  if (pageTitle) return pageTitle;

  return 'Submit form';
}

// ---------------------------------------------------------------------------
// Tool annotations inference
// ---------------------------------------------------------------------------

const READONLY_BUTTON_PATTERNS = /^(search|find|look|filter|browse|view|show|check|preview|get|fetch|retrieve|load)\b/i;
const DESTRUCTIVE_BUTTON_PATTERNS = /^(delete|remove|cancel|terminate|destroy|purge|revoke|unsubscribe|deactivate)\b/i;
const DESTRUCTIVE_URL_PATTERNS = /\/(delete|remove|cancel|destroy)\b/i;
const CONSEQUENTIAL_BUTTON_PATTERNS = /^(pay|buy|purchase|place\s+(an\s+)?order|check\s?out|complete\s+(order|purchase|payment)|confirm\s+(order|purchase|payment|booking)|book|reserve|transfer|send\s+money|donate|withdraw)\b/i;
const UNTRUSTED_CONTENT_PATTERNS = /\b(comment|comments|review|reviews|reply|replies|feedback|forum|discussion|testimonial|ticket|issue|post\s+comment|post\s+reply|leave\s+a\s+review|add\s+comment)\b/i;
const PAYMENT_FIELD_SELECTOR = 'input[autocomplete^="cc-"], input[autocomplete*=" cc-"]';

/** Consequential: destructive, payment-like button text, or card fields present. */
function isConsequential(submitText: string, destructive: boolean, root: ParentNode | null): boolean {
  if (destructive) return true;
  if (submitText && CONSEQUENTIAL_BUTTON_PATTERNS.test(submitText.trim())) return true;
  return !!root?.querySelector(PAYMENT_FIELD_SELECTOR);
}

/** Untrusted content: UGC forms (comments, reviews, replies, forum posts, tickets). */
function hasUntrustedContentSignals(submitText: string, actionUrl: string, root: ParentNode | null): boolean {
  if (submitText && UNTRUSTED_CONTENT_PATTERNS.test(submitText)) return true;
  if (actionUrl && UNTRUSTED_CONTENT_PATTERNS.test(actionUrl)) return true;
  if (!root) return false;
  const textareas = root.querySelectorAll('textarea, [contenteditable="true"], [role="textbox"]');
  for (const el of Array.from(textareas)) {
    const signals = [
      el.getAttribute('name'),
      el.id,
      el.getAttribute('placeholder'),
      el.getAttribute('aria-label'),
    ].filter(Boolean).join(' ');
    if (signals && UNTRUSTED_CONTENT_PATTERNS.test(signals)) return true;
  }
  return false;
}

function inferAnnotations(form: HTMLFormElement): ToolAnnotations {
  const annotations: ToolAnnotations = {};
  // Card fields imply a payment, even on JS-handled forms that default to GET.
  const hasPaymentFields = !!form.querySelector(PAYMENT_FIELD_SELECTOR);

  // Manual overrides via data-webmcp-* attributes take highest priority
  if (form.dataset['webmcpReadonly'] !== undefined) {
    annotations.readOnlyHint = form.dataset['webmcpReadonly'] !== 'false';
  }
  if (form.dataset['webmcpDestructive'] !== undefined) {
    annotations.destructiveHint = form.dataset['webmcpDestructive'] !== 'false';
  }
  if (form.dataset['webmcpIdempotent'] !== undefined) {
    annotations.idempotentHint = form.dataset['webmcpIdempotent'] !== 'false';
  }
  if (form.dataset['webmcpOpenworld'] !== undefined) {
    annotations.openWorldHint = form.dataset['webmcpOpenworld'] !== 'false';
  }
  if (form.dataset['webmcpConsequential'] !== undefined) {
    annotations.consequentialHint = form.dataset['webmcpConsequential'] !== 'false';
  }
  if (form.dataset['webmcpUntrusted'] !== undefined) {
    annotations.untrustedContentHint = form.dataset['webmcpUntrusted'] !== 'false';
  }

  const submitText = getSubmitButtonText(form);

  // readOnlyHint: GET method or common read-action button text
  if (annotations.readOnlyHint === undefined) {
    const isGet = form.method.toLowerCase() === 'get';
    const isReadLabel = submitText ? READONLY_BUTTON_PATTERNS.test(submitText.trim()) : false;
    if ((isGet || isReadLabel) && !hasPaymentFields) annotations.readOnlyHint = true;
  }

  // destructiveHint: common delete/cancel button text or URL path
  if (annotations.destructiveHint === undefined) {
    const isDestructiveLabel = submitText ? DESTRUCTIVE_BUTTON_PATTERNS.test(submitText.trim()) : false;
    const isDestructiveUrl = form.action ? DESTRUCTIVE_URL_PATTERNS.test(form.action) : false;
    if (isDestructiveLabel || isDestructiveUrl) annotations.destructiveHint = true;
  }

  // consequentialHint: lets the browser or agent require confirmation before high-stakes actions
  if (annotations.consequentialHint === undefined && annotations.readOnlyHint !== true) {
    if (isConsequential(submitText, annotations.destructiveHint === true, form)) {
      annotations.consequentialHint = true;
    }
  }

  // untrustedContentHint: flags tools handling external or user-generated content
  if (annotations.untrustedContentHint === undefined) {
    if (hasUntrustedContentSignals(submitText, form.action || '', form)) {
      annotations.untrustedContentHint = true;
    }
  }

  // idempotentHint: read-only forms and GET requests are naturally idempotent
  if (annotations.idempotentHint === undefined) {
    if (annotations.readOnlyHint === true || (form.method.toLowerCase() === 'get' && !hasPaymentFields)) {
      annotations.idempotentHint = true;
    }
  }

  // openWorldHint: forms that write/mutate data interact with external entities
  if (annotations.openWorldHint === undefined) {
    annotations.openWorldHint = annotations.readOnlyHint !== true;
  }

  // Return empty object if no non-default hints were inferred (avoids polluting registrations)
  const hasNonDefault =
    annotations.readOnlyHint === true ||
    annotations.consequentialHint === true ||
    annotations.untrustedContentHint === true ||
    form.dataset['webmcpUntrusted'] !== undefined ||
    annotations.destructiveHint === true ||
    annotations.idempotentHint === true ||
    annotations.openWorldHint === false;

  return hasNonDefault ? annotations : {};
}

// ---------------------------------------------------------------------------
// JSON Schema construction
// ---------------------------------------------------------------------------

/**
 * Returns the current DOM value of a control as a JSON Schema `default`, or
 * `undefined` if the control is empty/unchecked (no useful default to expose).
 * Number and range inputs are returned as numbers, not strings.
 */
function extractDefaultValue(
  control: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
): unknown {
  if (control instanceof HTMLInputElement) {
    const type = control.type.toLowerCase();
    if (type === 'checkbox') return control.checked ? true : undefined;
    if (type === 'radio') return undefined; // handled at the radio-group level
    if (type === 'number' || type === 'range') {
      return control.value !== '' ? parseFloat(control.value) : undefined;
    }
    return control.value !== '' ? control.value : undefined;
  }
  if (control instanceof HTMLTextAreaElement) {
    return control.value !== '' ? control.value : undefined;
  }
  if (control instanceof HTMLSelectElement) {
    if (control.multiple) {
      const selected = Array.from(control.options).filter((o) => o.selected).map((o) => o.value);
      return selected.length > 0 ? selected : undefined;
    }
    return control.value !== '' ? control.value : undefined;
  }
  return undefined;
}

/**
 * Recursively collect native form controls inside shadow roots.
 * querySelectorAll() does not pierce shadow DOM, so Web Components and
 * design-system elements that render inputs inside their shadow root are
 * invisible to the standard form scan. This helper walks every element,
 * enters its shadowRoot when present, and collects inputs/textareas/selects.
 */
function collectShadowControls(
  root: Element | ShadowRoot,
  visited = new Set<Element | ShadowRoot>(),
): Array<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement> {
  if (visited.has(root)) return [];
  visited.add(root);
  const results: Array<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement> = [];
  for (const el of Array.from(root.querySelectorAll('*'))) {
    if (el.shadowRoot) {
      const found = Array.from(
        el.shadowRoot.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
          'input, textarea, select',
        ),
      );
      if (found.length > 0) {
        debugLog(`[auto-webmcp] shadow: found ${found.length} control(s) in ${el.tagName.toLowerCase()} shadow root:`, found.map(f => `${f.tagName.toLowerCase()}[type=${f.type ?? '?'}][name="${(f as HTMLInputElement).name}"][id="${f.id}"]`));
      }
      results.push(...found, ...collectShadowControls(el.shadowRoot, visited));
    }
  }
  return results;
}

/**
 * Collect native controls associated with a form.
 * Uses form.elements to include controls outside the form subtree that point
 * to this form via the HTML `form` attribute.
 */
function collectFormAssociatedControls(
  form: HTMLFormElement,
): Array<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement> {
  const controls = Array.from(form.elements).filter(
    (el): el is HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement =>
      el instanceof HTMLInputElement ||
      el instanceof HTMLTextAreaElement ||
      el instanceof HTMLSelectElement,
  );

  const seen = new Set<Element>(controls);
  for (const shadowControl of collectShadowControls(form)) {
    if (!seen.has(shadowControl)) {
      controls.push(shadowControl);
      seen.add(shadowControl);
    }
  }

  return controls;
}

function buildSchema(form: HTMLFormElement, ctx: SchemaBuildContext): { schema: JsonSchema; fieldElements: Map<string, Element> } {
  const properties: Record<string, JsonSchemaProperty> = {};
  const required: string[] = [];
  const fieldElements = new Map<string, Element>();

  // Track which radio/checkbox group names we've already processed
  const processedRadioGroups = new Set<string>();
  const processedCheckboxGroups = new Set<string>();

  const controls = collectFormAssociatedControls(form);

  for (const control of controls) {
    const name = control.name;
    const fieldKey = name || resolveNativeControlFallbackKey(control);
    if (!fieldKey) continue;

    // Skip already-processed radio groups
    if (control instanceof HTMLInputElement && control.type === 'radio') {
      if (processedRadioGroups.has(fieldKey)) continue;
      processedRadioGroups.add(fieldKey);
    }

    // Skip already-processed checkbox groups
    if (control instanceof HTMLInputElement && control.type === 'checkbox') {
      if (processedCheckboxGroups.has(fieldKey)) continue;
      processedCheckboxGroups.add(fieldKey);
    }

    const schemaProp = inputTypeToSchema(control);
    if (!schemaProp) continue; // skipped types (hidden, password, file, etc.)
    if (!isControlVisible(control)) continue; // display:none, aria-hidden, disabled fieldset

    // Enrich with title and description
    schemaProp.title = inferFieldTitle(control);
    const sensitivity = classifyForSchema(control, fieldKey, getAssociatedLabelText(control), schemaProp.title, ctx);
    if (sensitivity === 'blocked') continue;
    const desc = inferFieldDescription(control);
    if (desc) schemaProp.description = desc;
    applyClassification(schemaProp, fieldKey, sensitivity, ctx);

    // Attach current DOM value as JSON Schema 'default' so agents know the pre-filled state
    const defaultVal = extractDefaultValue(control);
    if (defaultVal !== undefined) schemaProp.default = defaultVal;

    // For radio groups, add enum, anyOf, and default (currently checked value)
    if (control instanceof HTMLInputElement && control.type === 'radio') {
      schemaProp.enum = collectRadioEnum(form, fieldKey);
      const radioAnyOf = collectRadioAnyOf(form, fieldKey);
      if (radioAnyOf.length > 0) schemaProp.anyOf = radioAnyOf;
      const checkedRadio = Array.from(form.elements).find(
        (el): el is HTMLInputElement =>
          el instanceof HTMLInputElement &&
          el.type === 'radio' &&
          el.name === fieldKey &&
          el.checked,
      );
      if (checkedRadio?.value) schemaProp.default = checkedRadio.value;
    }

    // For checkbox groups (multiple checkboxes with same name), upgrade to array schema
    if (control instanceof HTMLInputElement && control.type === 'checkbox') {
      const checkboxValues = collectCheckboxEnum(form, fieldKey);
      if (checkboxValues.length > 1) {
        const arrayProp: JsonSchemaProperty = {
          type: 'array',
          items: { type: 'string', enum: checkboxValues },
          title: schemaProp.title,
        };
        if (schemaProp.description) arrayProp.description = schemaProp.description;
        const checkedBoxes = Array.from(form.elements)
          .filter(
            (el): el is HTMLInputElement =>
              el instanceof HTMLInputElement &&
              el.type === 'checkbox' &&
              el.name === fieldKey &&
              el.checked,
          )
          .map((b) => b.value);
        if (checkedBoxes.length > 0) arrayProp.default = checkedBoxes;
        properties[fieldKey] = arrayProp;
        if (control.required) required.push(fieldKey);
        continue;
      }
    }

    properties[fieldKey] = schemaProp;

    // Track id-keyed or aria-label-keyed fields for the interceptor
    if (!name) {
      fieldElements.set(fieldKey, control);
    }

    // Mark as required — check both the native attribute AND shadow host chain.
    // Web Component wrappers (e.g. lightning-input-field[required]) set required on the
    // host element, not on the inner <input>, so control.required may be false even when
    // the field is logically required.
    let isRequired = control.required;
    if (!isRequired) {
      let hostNode: Element = control;
      while (true) {
        const root = hostNode.getRootNode();
        if (!(root instanceof ShadowRoot)) break;
        const host = root.host;
        if (host.hasAttribute('required') || host.getAttribute('aria-required') === 'true') {
          isRequired = true;
          break;
        }
        hostNode = host;
      }
    }
    if (isRequired) required.push(fieldKey);
  }

  // ARIA role-based controls (custom components not using native inputs)
  const ariaControls = collectAriaControls(form);
  const processedAriaRadioGroups = new Set<string>();

  for (const { el, role, key, enumValues, enumAnyOf } of ariaControls) {
    if (properties[key]) continue; // already covered by a native control

    if (role === 'radio') {
      if (processedAriaRadioGroups.has(key)) continue;
      processedAriaRadioGroups.add(key);
    }

    const schemaProp = ariaRoleToSchema(el, role);

    // Apply pre-computed enum for grouped ARIA radiogroups (role="radiogroup" ancestor)
    if (enumValues && enumValues.length > 0) {
      schemaProp.enum = enumValues;
      if (enumAnyOf && enumAnyOf.length > 0) schemaProp.anyOf = enumAnyOf;
    }

    schemaProp.title = inferAriaFieldTitle(el);
    const ariaSensitivity = classifyForSchema(el, key, schemaProp.title, schemaProp.title, ctx);
    if (ariaSensitivity === 'blocked') continue;
    const desc = inferAriaFieldDescription(el);
    if (desc) schemaProp.description = desc;
    applyClassification(schemaProp, key, ariaSensitivity, ctx);

    properties[key] = schemaProp;
    fieldElements.set(key, el);

    if (el.getAttribute('aria-required') === 'true') {
      required.push(key);
    }
  }

  return { schema: { '$schema': 'https://json-schema.org/draft/2020-12/schema', type: 'object', properties, required }, fieldElements };
}

/** Matches auto-generated IDs that frameworks (React, etc.) assign and that carry no semantic meaning. */
const AUTO_GENERATED_ID_RE = /^_r_[0-9a-z]+_$|^:[a-z0-9]+:$/i;

/** Derive a schema key for a native control that lacks a name attribute */
function resolveNativeControlFallbackKey(
  control: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
): string | null {
  const el = control as HTMLElement;
  if (el.dataset['webmcpName']) return sanitizeName(el.dataset['webmcpName']!);
  // Skip auto-generated framework IDs (React: _r_1_, :r0:) — they are not meaningful.
  // Prefer aria-label or placeholder which carry semantic meaning.
  if (control.id && !AUTO_GENERATED_ID_RE.test(control.id)) return sanitizeName(control.id);
  const label = control.getAttribute('aria-label');
  if (label) return sanitizeName(label);
  // Fallback: placeholder text — common for minimalist forms (e.g. Ghost newsletter)
  // that have no name/id/aria-label on their inputs.
  if (
    (control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement) &&
    control.placeholder?.trim()
  ) {
    return sanitizeName(control.placeholder.trim());
  }
  // Shadow host chain: Web Component wrappers (e.g. Salesforce lightning-input-field,
  // lightning-input) carry the semantic field identifier on the host element, not on the
  // inner <input>. Walk up through shadow roots to find field-name / label / name / aria-label.
  const hostKey = resolveShadowHostKey(control);
  if (hostKey) return hostKey;
  // Final fallback: input type for typed inputs without any text identifier.
  if (control instanceof HTMLInputElement && control.type !== 'text') {
    return control.type;
  }
  return null;
}

/**
 * Walk up the shadow root host chain from a shadow DOM element and return the first
 * meaningful field identifier found on a host element.
 * Checks (in order): field-name, label, aria-label, name attributes.
 * Covers Salesforce LWC (lightning-input-field[field-name]), generic Web Components,
 * and any design system that wraps native inputs in custom elements.
 */
function resolveShadowHostKey(el: Element): string | null {
  let node: Element = el;
  while (true) {
    const root = node.getRootNode();
    if (!(root instanceof ShadowRoot)) break;
    const host = root.host;
    const fieldName = host.getAttribute('field-name');
    if (fieldName) { debugLog('[auto-webmcp] shadow host key: field-name=', fieldName); return sanitizeName(fieldName); }
    const hostLabel = host.getAttribute('label') || host.getAttribute('aria-label');
    if (hostLabel) { debugLog('[auto-webmcp] shadow host key: label=', hostLabel); return sanitizeName(hostLabel); }
    const hostName = host.getAttribute('name');
    if (hostName) { debugLog('[auto-webmcp] shadow host key: name=', hostName); return sanitizeName(hostName); }
    node = host;
  }
  return null;
}

/** Key derivation for ARIA / contenteditable elements that are not native form controls. */
function resolveAriaElementKey(el: Element): string | null {
  if ((el as HTMLElement).dataset['webmcpName']) return sanitizeName((el as HTMLElement).dataset['webmcpName']!);
  if (el.id && !AUTO_GENERATED_ID_RE.test(el.id)) return sanitizeName(el.id);
  const label = el.getAttribute('aria-label');
  if (label) return sanitizeName(label);
  const placeholder = el.getAttribute('placeholder');
  if (placeholder) return sanitizeName(placeholder);
  return null;
}

type AriaControlEntry = {
  el: Element;
  role: AriaRole;
  key: string;
  enumValues?: string[];
  enumAnyOf?: Array<{ type: 'string'; const: string; title: string }>;
};

/** Collect ARIA-role-based interactive elements inside a form, excluding native inputs.
 *  ARIA radio elements inside a role="radiogroup" ancestor are collapsed into a single
 *  enum field keyed on the group, matching native radio group behaviour. */
function collectAriaControls(form: HTMLFormElement): Array<AriaControlEntry> {
  const selector = ARIA_ROLES_TO_SCAN.map((r) => `[role="${r}"]`).join(', ');
  const rawResults: Array<{ el: Element; role: AriaRole; key: string }> = [];

  for (const el of Array.from(form.querySelectorAll(selector))) {
    // Skip native inputs — already handled above
    if (
      el instanceof HTMLInputElement ||
      el instanceof HTMLTextAreaElement ||
      el instanceof HTMLSelectElement
    ) continue;

    // Skip hidden elements
    if (el.getAttribute('aria-hidden') === 'true' || (el as HTMLElement).hidden) continue;

    const role = el.getAttribute('role') as AriaRole;
    const key = resolveAriaFieldKey(el);
    if (!key) continue;

    rawResults.push({ el, role, key });
  }

  // Group ARIA radios by their nearest role="radiogroup" ancestor
  const radioEntries = rawResults.filter((e) => e.role === 'radio');
  const nonRadioEntries: AriaControlEntry[] = rawResults.filter((e) => e.role !== 'radio');

  const radioGroupMap = new Map<Element, Array<Element>>();
  const ungroupedRadios: AriaControlEntry[] = [];

  for (const entry of radioEntries) {
    const group = entry.el.closest('[role="radiogroup"]');
    if (group) {
      if (!radioGroupMap.has(group)) radioGroupMap.set(group, []);
      radioGroupMap.get(group)!.push(entry.el);
    } else {
      ungroupedRadios.push(entry);
    }
  }

  const groupedEntries: AriaControlEntry[] = [];
  for (const [group, members] of radioGroupMap) {
    const groupKey = resolveAriaFieldKey(group);
    if (!groupKey) continue;
    const enumValues = members
      .map((el) => (el.getAttribute('data-value') ?? el.getAttribute('aria-label') ?? el.textContent ?? '').trim())
      .filter(Boolean);
    const enumAnyOf = members
      .map((el) => {
        const val = (el.getAttribute('data-value') ?? el.getAttribute('aria-label') ?? el.textContent ?? '').trim();
        const title = (el.getAttribute('aria-label') ?? el.textContent ?? '').trim();
        return { type: 'string' as const, const: val, title: title || val };
      })
      .filter((e) => e.const !== '');
    if (enumValues.length > 0) {
      groupedEntries.push({ el: group, role: 'radio', key: groupKey, enumValues, enumAnyOf });
    }
  }

  return [...nonRadioEntries, ...groupedEntries, ...ungroupedRadios];
}

/** Derive a schema key from an ARIA element */
function resolveAriaFieldKey(el: Element): string | null {
  const htmlEl = el as HTMLElement;
  if (htmlEl.dataset?.['webmcpName']) return sanitizeName(htmlEl.dataset['webmcpName']!);
  if (el.id) return sanitizeName(el.id);
  const label = el.getAttribute('aria-label');
  if (label) return sanitizeName(label);
  const labelledById = el.getAttribute('aria-labelledby');
  if (labelledById) {
    const text = document.getElementById(labelledById)?.textContent?.trim();
    if (text) return sanitizeName(text);
  }
  return null;
}

function inferAriaFieldTitle(el: Element): string {
  const htmlEl = el as HTMLElement;
  if (htmlEl.dataset?.['webmcpTitle']) return htmlEl.dataset['webmcpTitle']!;
  const label = el.getAttribute('aria-label');
  if (label) return label.trim();
  const labelledById = el.getAttribute('aria-labelledby');
  if (labelledById) {
    const text = document.getElementById(labelledById)?.textContent?.trim();
    if (text) return text;
  }
  if (el.id) return humanizeName(el.id);
  return '';
}

function inferAriaFieldDescription(el: Element): string {
  const nativeParamDesc = el.getAttribute('toolparamdescription');
  if (nativeParamDesc) return nativeParamDesc.trim();
  const htmlEl = el as HTMLElement;
  if (htmlEl.dataset?.['webmcpDescription']) return htmlEl.dataset['webmcpDescription']!;
  const ariaDesc = el.getAttribute('aria-description');
  if (ariaDesc) return ariaDesc;
  const describedById = el.getAttribute('aria-describedby');
  if (describedById) {
    const text = document.getElementById(describedById)?.textContent?.trim();
    if (text) return text;
  }
  const placeholder = el.getAttribute('placeholder') ?? (el as HTMLElement).dataset?.['placeholder'];
  if (placeholder) return placeholder.trim();
  return '';
}

function inferFieldTitle(
  control: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
): string {
  // 1. data-webmcp-title
  if ('dataset' in control && (control as HTMLElement).dataset['webmcpTitle']) {
    return (control as HTMLElement).dataset['webmcpTitle']!;
  }

  // 2. Associated <label> text
  const labelText = getAssociatedLabelText(control);
  if (labelText) return labelText;

  // 3. name attribute (humanised)
  if (control.name) return humanizeName(control.name);

  // 4. id attribute (humanised)
  if (control.id) return humanizeName(control.id);

  // 5. placeholder text (last resort for inputs with no name/id/label)
  if (
    (control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement) &&
    control.placeholder?.trim()
  ) {
    return control.placeholder.trim();
  }

  return '';
}

function inferFieldDescription(
  control: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
): string {
  // 1. Native toolparamdescription attribute (spec)
  const nativeParamDesc = control.getAttribute('toolparamdescription');
  if (nativeParamDesc) return nativeParamDesc.trim();

  // 2. data-webmcp-description
  const el = control as HTMLElement;
  if (el.dataset['webmcpDescription']) return el.dataset['webmcpDescription']!;

  // 2. aria-description or aria-describedby
  const ariaDesc = control.getAttribute('aria-description');
  if (ariaDesc) return ariaDesc;

  const describedById = control.getAttribute('aria-describedby');
  if (describedById) {
    const descEl = document.getElementById(describedById);
    if (descEl?.textContent?.trim()) return descEl.textContent.trim();
  }

  // 3. placeholder (only as a last resort — can be noisy)
  if (control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement) {
    const ph = control.placeholder?.trim();
    if (ph && ph.length > 0) return ph;
  }

  // 4. Associated label text (if title didn't use it, use it for description)
  return '';
}

function getAssociatedLabelText(
  control: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
): string {
  // 1a. Labels collection (for/id association) — light DOM
  if (control.id) {
    const label = document.querySelector<HTMLLabelElement>(`label[for="${CSS.escape(control.id)}"]`);
    if (label) {
      const text = labelTextWithoutNested(label);
      if (text) return text;
    }
  }

  // 1b. Same shadow root label search — Web Components render labels inside their own
  // shadow root so document.querySelector() cannot find them. Search the same root node.
  const ownRoot = control.getRootNode();
  if (ownRoot instanceof ShadowRoot) {
    if (control.id) {
      const shadowLabel = ownRoot.querySelector<HTMLLabelElement>(`label[for="${CSS.escape(control.id)}"]`);
      if (shadowLabel) {
        const text = labelTextWithoutNested(shadowLabel);
        if (text) return text;
      }
    }
    // Also try: first <label> or element with slot="label" in same shadow root
    const anyLabel = ownRoot.querySelector<HTMLLabelElement>('label');
    if (anyLabel) {
      const text = labelTextWithoutNested(anyLabel);
      if (text) return text;
    }
  }

  // 2. Wrapping <label> (works within the same shadow root via closest())
  const parent = control.closest('label');
  if (parent) {
    const text = labelTextWithoutNested(parent);
    if (text) return text;
  }

  // 3. label / aria-label on shadow host elements
  let node: Element = control;
  while (true) {
    const root = node.getRootNode();
    if (!(root instanceof ShadowRoot)) break;
    const host = root.host;
    const hostLabel = host.getAttribute('label') || host.getAttribute('aria-label');
    if (hostLabel) return hostLabel;
    node = host;
  }

  return '';
}

function labelTextWithoutNested(label: HTMLLabelElement): string {
  // Clone and remove any nested input/select/textarea before getting text
  const clone = label.cloneNode(true) as HTMLLabelElement;
  clone.querySelectorAll('input, select, textarea, button').forEach((el) => el.remove());
  return clone.textContent?.trim() ?? '';
}

function humanizeName(raw: string): string {
  return raw
    .replace(/[-_]/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Returns false if the control is currently not visible to the user:
 * display:none, visibility:hidden, aria-hidden ancestor, or inside a disabled fieldset.
 * Used to exclude conditional/hidden fields from the registered schema so agents
 * are not offered fields that are not currently applicable.
 *
 * Note: <input type="hidden"> is excluded earlier by inputTypeToSchema returning null —
 * this check never runs for hidden-type inputs.
 */
function isControlVisible(el: HTMLElement): boolean {
  const style = window.getComputedStyle(el);
  if (style.display === 'none') return false;
  if (style.visibility === 'hidden') return false;
  // offsetParent is null for display:none (already caught) AND position:fixed (which IS visible)
  if (el.offsetParent === null && style.position !== 'fixed') return false;

  // Walk up ancestors checking for aria-hidden
  let node: Element | null = el;
  while (node && node !== document.body) {
    if (node.getAttribute('aria-hidden') === 'true') return false;
    node = node.parentElement;
  }

  // Disabled fieldset hides all its controls from agents
  if (el.closest('fieldset')?.disabled) return false;

  return true;
}

// ---------------------------------------------------------------------------
// Orphan input group analysis (inputs not inside a <form> element)
// ---------------------------------------------------------------------------

/**
 * Derive ToolMetadata from a group of form controls that are NOT inside a <form>.
 * Used by discovery.ts's orphan-input scanner for pages like newsletter landing pages.
 */
export function analyzeOrphanInputGroup(
  container: Element,
  inputs: Array<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | HTMLElement>,
  submitBtn: HTMLButtonElement | HTMLInputElement | null,
  packs: CountryPack[] = [],
): ToolMetadata {
  const name = inferOrphanToolName(container, submitBtn);
  const ctx: SchemaBuildContext = { packs, policy: createPolicy() };
  const { schema: inputSchema, fieldElements } = buildSchemaFromInputs(inputs, ctx);
  const annotations = inferOrphanAnnotations(container, submitBtn);
  applySensitiveAnnotations(annotations, ctx.policy);
  const description = withRequiresUser(inferOrphanToolDescription(container), ctx.policy);
  const title = inferOrphanToolTitle(container, submitBtn);
  return { name, ...(title && { title }), description, inputSchema, annotations, fieldElements, sensitive: ctx.policy };
}

function inferOrphanToolTitle(
  container: Element,
  submitBtn: HTMLButtonElement | HTMLInputElement | null,
): string {
  const submitText =
    submitBtn instanceof HTMLInputElement
      ? submitBtn.value.trim()
      : (submitBtn?.textContent?.trim() ?? '');
  const raw =
    (container instanceof HTMLElement ? container.dataset['webmcpToolTitle'] : '') ||
    getNearestHeadingTextFrom(container) ||
    submitText;
  return raw.replace(/\s+/g, ' ').trim().slice(0, 60);
}

function inferOrphanAnnotations(
  container: Element,
  submitBtn: HTMLButtonElement | HTMLInputElement | null,
): ToolAnnotations {
  const annotations: ToolAnnotations = {};
  const submitText =
    submitBtn instanceof HTMLInputElement
      ? submitBtn.value.trim()
      : (submitBtn?.textContent?.trim() ?? '');

  if (container instanceof HTMLElement && container.dataset['webmcpUntrusted'] !== undefined) {
    annotations.untrustedContentHint = container.dataset['webmcpUntrusted'] !== 'false';
  }
  if (READONLY_BUTTON_PATTERNS.test(submitText)) {
    annotations.readOnlyHint = true;
    annotations.idempotentHint = true;
  }
  if (DESTRUCTIVE_BUTTON_PATTERNS.test(submitText)) {
    annotations.destructiveHint = true;
  }
  if (annotations.readOnlyHint !== true && isConsequential(submitText, annotations.destructiveHint === true, container)) {
    annotations.consequentialHint = true;
  }
  if (annotations.untrustedContentHint === undefined && hasUntrustedContentSignals(submitText, '', container)) {
    annotations.untrustedContentHint = true;
  }
  if (annotations.readOnlyHint !== true) {
    annotations.openWorldHint = true;
  }

  const hasNonDefault =
    annotations.readOnlyHint === true ||
    annotations.consequentialHint === true ||
    annotations.untrustedContentHint === true ||
    annotations.destructiveHint === true ||
    annotations.idempotentHint === true ||
    annotations.openWorldHint === false;

  return hasNonDefault ? annotations : {};
}

function inferOrphanToolName(
  container: Element,
  submitBtn: HTMLButtonElement | HTMLInputElement | null,
): string {
  // 1. Submit button text
  if (submitBtn) {
    const text =
      submitBtn instanceof HTMLInputElement
        ? submitBtn.value.trim()
        : submitBtn.textContent?.trim() ?? '';
    if (text && text.length > 0 && text.length < 80) return sanitizeName(text);
  }

  // 2. Nearest heading within or above the container
  const heading = getNearestHeadingTextFrom(container);
  if (heading) return sanitizeName(heading);

  // 3. Page title
  const title = document.title?.trim();
  if (title) return sanitizeName(title);

  return `form_${++formIndex}`;
}

function inferOrphanToolDescription(container: Element): string {
  // Nearest heading within or above the container
  const heading = getNearestHeadingTextFrom(container);
  const pageTitle = document.title?.trim();
  if (heading && pageTitle && heading !== pageTitle) return `${heading} on ${pageTitle}`;
  if (heading) return heading;
  if (pageTitle) return pageTitle;
  return 'Submit form';
}

/**
 * Generic heading search starting from any Element (not just HTMLFormElement).
 * Walks up the DOM checking preceding siblings and parent elements.
 */
function getNearestHeadingTextFrom(el: Element): string {
  // Also check headings inside the container itself
  const inner = el.querySelector('h1, h2, h3');
  if (inner?.textContent?.trim()) return inner.textContent.trim();

  let node: Element | null = el;
  while (node) {
    let sibling = node.previousElementSibling;
    while (sibling) {
      if (/^H[1-3]$/i.test(sibling.tagName)) {
        const text = sibling.textContent?.trim() ?? '';
        if (text) return text;
      }
      sibling = sibling.previousElementSibling;
    }
    node = node.parentElement;
    if (!node || node === document.body) break;
  }
  return '';
}

/**
 * Build a JSON Schema from an array of form controls (no <form> context needed).
 * Reuses the same field title/description inference as buildSchema().
 */
function buildSchemaFromInputs(
  inputs: Array<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | HTMLElement>,
  ctx: SchemaBuildContext,
): { schema: JsonSchema; fieldElements: Map<string, Element> } {
  const properties: Record<string, JsonSchemaProperty> = {};
  const required: string[] = [];
  const fieldElements = new Map<string, Element>();
  const processedRadioGroups = new Set<string>();
  const processedCheckboxGroups = new Set<string>();

  for (const control of inputs) {
    // ARIA / contenteditable elements (e.g. Twitter compose box, Notion editor)
    if (!(control instanceof HTMLInputElement) && !(control instanceof HTMLTextAreaElement) && !(control instanceof HTMLSelectElement)) {
      const fieldKey = resolveAriaElementKey(control);
      if (!fieldKey) continue;
      if (!isControlVisible(control)) continue;
      const prop: JsonSchemaProperty = { type: 'string' };
      prop.title = control.getAttribute('aria-label') ?? fieldKey;
      const editableSensitivity = classifyForSchema(control, fieldKey, prop.title, prop.title, ctx);
      if (editableSensitivity === 'blocked') continue;
      applyClassification(prop, fieldKey, editableSensitivity, ctx);
      const desc = control.getAttribute('aria-description') ?? control.getAttribute('aria-describedby') ? null : null;
      if (desc) prop.description = desc;
      properties[fieldKey] = prop;
      fieldElements.set(fieldKey, control);
      required.push(fieldKey);
      continue;
    }

    const rawName = (control as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement).name;
    // Sanitize the raw name (handles namespaced names like "issue[title]" → "issue_title")
    // so schema keys match the sanitized keys used in the execute handler.
    const fieldKey = (rawName ? sanitizeName(rawName) : null) || resolveNativeControlFallbackKey(control);
    if (!fieldKey) continue;

    if (control instanceof HTMLInputElement && control.type === 'radio') {
      if (processedRadioGroups.has(fieldKey)) continue;
      processedRadioGroups.add(fieldKey);
    }

    if (control instanceof HTMLInputElement && control.type === 'checkbox') {
      if (processedCheckboxGroups.has(fieldKey)) continue;
      processedCheckboxGroups.add(fieldKey);
    }

    const schemaProp = inputTypeToSchema(control);
    if (!schemaProp) continue; // skipped types (hidden, password, file, etc.)
    if (!isControlVisible(control)) continue; // display:none, aria-hidden, disabled fieldset

    schemaProp.title = inferFieldTitle(control);
    const sensitivity = classifyForSchema(control, fieldKey, getAssociatedLabelText(control), schemaProp.title, ctx);
    if (sensitivity === 'blocked') continue;
    const desc = inferFieldDescription(control);
    if (desc) schemaProp.description = desc;
    applyClassification(schemaProp, fieldKey, sensitivity, ctx);

    // For checkbox groups, derive values from the inputs array (no form context here)
    if (control instanceof HTMLInputElement && control.type === 'checkbox') {
      const checkboxValues = inputs
        .filter((i): i is HTMLInputElement => i instanceof HTMLInputElement && i.type === 'checkbox' && i.name === fieldKey)
        .map((cb) => cb.value)
        .filter((v) => v !== '' && v !== 'on');
      if (checkboxValues.length > 1) {
        const arrayProp: JsonSchemaProperty = {
          type: 'array',
          items: { type: 'string', enum: checkboxValues },
          title: schemaProp.title,
        };
        if (schemaProp.description) arrayProp.description = schemaProp.description;
        properties[fieldKey] = arrayProp;
        if (control.required) required.push(fieldKey);
        continue;
      }
    }

    properties[fieldKey] = schemaProp;
    if (!rawName) fieldElements.set(fieldKey, control);
    if (control.required) required.push(fieldKey);
  }

  return { schema: { '$schema': 'https://json-schema.org/draft/2020-12/schema', type: 'object', properties, required }, fieldElements };
}
