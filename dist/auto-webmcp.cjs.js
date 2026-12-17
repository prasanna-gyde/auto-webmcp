"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/index.ts
var src_exports = {};
__export(src_exports, {
  autoWebMCP: () => autoWebMCP
});
module.exports = __toCommonJS(src_exports);

// src/config.ts
function resolveConfig(userConfig) {
  const strict = userConfig?.paramBinding?.strict ?? false;
  const enableAliasResolution = strict ? false : userConfig?.paramBinding?.enableAliasResolution ?? true;
  return {
    exclude: userConfig?.exclude ?? [],
    autoSubmit: userConfig?.autoSubmit ?? false,
    declarativeMode: userConfig?.declarativeMode ?? "skip",
    paramBinding: {
      strict,
      enableAliasResolution
    },
    execution: {
      timeoutMs: Math.max(100, userConfig?.execution?.timeoutMs ?? 15e3)
    },
    overrides: userConfig?.overrides ?? {},
    preserveExisting: userConfig?.preserveExisting ?? false,
    packs: userConfig?.packs ?? [],
    debug: userConfig?.debug ?? false
  };
}

// src/log.ts
var enabled = false;
function setDebug(value) {
  enabled = value;
}
function debugLog(...args) {
  if (enabled)
    console.log(...args);
}

// src/sensitive.ts
var CORE_RULES = [
  // Credentials and authentication factors (NIST SP 800-63B, PSD2 SCA, RBI AFA)
  {
    id: "core.otp",
    label: "One-time code",
    action: "block",
    autocomplete: ["one-time-code"],
    match: /\b(otp|one time (pass(word|code)?|code)|verification code|auth(entication)? code|2fa|mfa|totp|sms code|bestätigungscode)\b|ओटीपी|सत्यापन कोड/
  },
  {
    id: "core.password",
    label: "Password",
    action: "block",
    autocomplete: ["current-password", "new-password", "webauthn"],
    match: /\b(password|passcode|passwd|passwort|mot de passe)\b/
  },
  {
    id: "core.secret-pin",
    label: "PIN",
    action: "block",
    match: /\b(upi pin|m ?pin|atm pin|card pin|debit pin|transaction pin|t ?pin|pin number|security pin)\b|यूपीआई पिन/
  },
  {
    id: "core.security-answer",
    label: "Security answer",
    action: "block",
    match: /\b((security|secret) (question|answer)|maiden name|memorable (word|answer)|first pet)\b/
  },
  // Payment card data (PCI DSS v4.0.1 Req 3.3.1): the user enters it, never the agent
  {
    id: "core.card-number",
    label: "Card number",
    action: "block",
    autocomplete: ["cc-number"],
    match: /\b(card ?(number|no)|credit card|debit card|cc ?num(ber)?|ccnum|kartennummer|numéro de carte)\b/
  },
  {
    id: "core.card-csc",
    label: "Card security code",
    action: "block",
    autocomplete: ["cc-csc"],
    match: /\b(cvv2?|cvc2?|csc|cvn|card (security|verification) code|security code)\b/
  },
  {
    id: "core.card-expiry",
    label: "Card expiry",
    action: "block",
    autocomplete: ["cc-exp", "cc-exp-month", "cc-exp-year"],
    match: /\b((card|cc) exp\w*|exp(iry|iration)? (date|month|year|mm|yy)|valid (thru|through))\b/
  },
  // National IDs whose processing is most restricted
  {
    id: "in.aadhaar",
    label: "Aadhaar number",
    action: "block",
    match: /\b(aadhaa?r|adhaar|aadhaar vid)\b|आधार|ஆதார்|আধার|ఆధార్/
  },
  {
    id: "us.ssn",
    label: "Social Security number",
    action: "block",
    match: /\b(ssn|social security( number| no)?|soc sec)\b/
  },
  {
    id: "sg.nric",
    label: "NRIC/FIN",
    action: "block",
    match: /\b(nric|uinfin|nric ?\/? ?fin|fin (number|no))\b/
  },
  {
    id: "nl.bsn",
    label: "BSN",
    action: "block",
    match: /\b(bsn|burgerservicenummer|sofi ?nummer)\b/
  },
  {
    id: "ie.ppsn",
    label: "PPS number",
    action: "block",
    match: /\b(ppsn|pps (number|no)|personal public service)\b/
  },
  {
    id: "be.rrn",
    label: "National register number",
    action: "block",
    match: /\b(rijksregisternummer|registre national|niss|insz|national register number)\b/
  }
];
function getActivePacks(configured) {
  const queued = typeof window !== "undefined" ? window.__AUTO_WEBMCP_PACKS ?? [] : [];
  const byId = /* @__PURE__ */ new Map();
  for (const pack of [...configured, ...queued]) {
    if (pack && Array.isArray(pack.rules))
      byId.set(pack.id, pack);
  }
  return Array.from(byId.values());
}
function readOverride(el) {
  const raw = el.getAttribute("data-webmcp-sensitive")?.trim().toLowerCase();
  return raw === "allow" || raw === "redact" || raw === "block" ? raw : null;
}
function fieldText(el, labelText) {
  const parts = [
    el.getAttribute("name"),
    el.id,
    labelText,
    el.getAttribute("placeholder"),
    el.getAttribute("aria-label"),
    el.getAttribute("title")
  ];
  return parts.filter(Boolean).join(" ").toLowerCase().replace(/[_\-.]+/g, " ").replace(/([a-z])([0-9])/g, "$1 $2");
}
function autocompleteTokens(el) {
  return (el.getAttribute("autocomplete") ?? "").toLowerCase().split(/\s+/).filter(Boolean);
}
function ruleMatches(rule, text, tokens) {
  if (rule.autocomplete?.some((t) => tokens.includes(t)))
    return true;
  if (!rule.match || !rule.match.test(text))
    return false;
  return !(rule.exclude && rule.exclude.test(text));
}
var OVERRIDE_RULE = { id: "site.override", label: "Sensitive field", action: "block" };
function classifyField(el, labelText, packs) {
  const override = readOverride(el);
  if (override === "allow")
    return null;
  const text = fieldText(el, labelText);
  const tokens = autocompleteTokens(el);
  let matched = null;
  for (const rule of CORE_RULES) {
    if (ruleMatches(rule, text, tokens)) {
      matched = rule;
      break;
    }
  }
  if (!matched) {
    outer:
      for (const pack of packs) {
        for (const rule of pack.rules) {
          if (ruleMatches(rule, text, tokens)) {
            matched = rule;
            break outer;
          }
        }
      }
  }
  if (override)
    return { rule: matched ?? { ...OVERRIDE_RULE, action: override }, action: override };
  return matched ? { rule: matched, action: matched.action } : null;
}
function createPolicy() {
  return { blocked: [], redacted: /* @__PURE__ */ new Set(), rules: /* @__PURE__ */ new Map() };
}
function hasSensitiveFields(policy) {
  return !!policy && (policy.blocked.length > 0 || policy.redacted.size > 0);
}
function applyRuleToSchema(prop, rule) {
  if (prop.type !== "string")
    return;
  if (rule.pattern && !prop.pattern)
    prop.pattern = rule.pattern;
  if (rule.maxLength && !prop.maxLength)
    prop.maxLength = rule.maxLength;
  if (rule.hint)
    prop.description = prop.description ? `${prop.description} (${rule.hint})` : rule.hint;
}
function maskValue(value) {
  if (Array.isArray(value))
    return value.map(maskValue);
  if (typeof value !== "string" || value === "")
    return value;
  const chars = Array.from(value);
  const alnumIdx = chars.map((c, i) => /[A-Za-z0-9]/.test(c) ? i : -1).filter((i) => i >= 0);
  const keep = alnumIdx.length > 4 ? new Set(alnumIdx.slice(-4)) : /* @__PURE__ */ new Set();
  return chars.map((c, i) => /[A-Za-z0-9]/.test(c) && !keep.has(i) ? "X" : c).join("");
}
function sanitizeValues(values, exposedKeys, policy) {
  if (!exposedKeys)
    return values;
  const out = {};
  for (const [key, value] of Object.entries(values)) {
    if (!exposedKeys.has(key))
      continue;
    out[key] = policy?.redacted.has(key) ? maskValue(value) : value;
  }
  return out;
}

// src/schema.ts
var ARIA_ROLES_TO_SCAN = [
  "textbox",
  "combobox",
  "checkbox",
  "radio",
  "switch",
  "spinbutton",
  "searchbox",
  "slider"
];
function inputTypeToSchema(input) {
  if (input instanceof HTMLInputElement) {
    return mapInputElement(input);
  }
  if (input instanceof HTMLTextAreaElement) {
    return { type: "string" };
  }
  if (input instanceof HTMLSelectElement) {
    return mapSelectElement(input);
  }
  return null;
}
function mapInputElement(input) {
  const type = input.type.toLowerCase();
  switch (type) {
    case "text":
    case "search":
    case "tel":
      return buildStringSchema(input);
    case "email":
      return { ...buildStringSchema(input), format: "email" };
    case "url":
      return { ...buildStringSchema(input), format: "uri" };
    case "number":
    case "range": {
      const prop = { type: "number" };
      if (input.min !== "")
        prop.minimum = parseFloat(input.min);
      if (input.max !== "")
        prop.maximum = parseFloat(input.max);
      return prop;
    }
    case "date":
      return { type: "string", format: "date" };
    case "datetime-local":
      return { type: "string", format: "date-time" };
    case "time":
      return { type: "string", format: "time" };
    case "month":
      return { type: "string", pattern: "^\\d{4}-\\d{2}$" };
    case "week":
      return { type: "string", pattern: "^\\d{4}-W\\d{2}$" };
    case "color":
      return { type: "string", pattern: "^#[0-9a-fA-F]{6}$" };
    case "checkbox":
      return { type: "boolean" };
    case "radio":
      return { type: "string" };
    case "file":
    case "hidden":
    case "submit":
    case "reset":
    case "button":
    case "image":
      return null;
    case "password":
      return null;
    default:
      return { type: "string" };
  }
}
function buildStringSchema(input) {
  const prop = { type: "string" };
  if (input.minLength > 0)
    prop.minLength = input.minLength;
  if (input.maxLength > 0 && input.maxLength !== 524288)
    prop.maxLength = input.maxLength;
  if (input.pattern)
    prop.pattern = input.pattern;
  const listId = input.getAttribute("list");
  if (listId) {
    const datalist = input.ownerDocument.getElementById(listId);
    if (datalist instanceof HTMLDataListElement) {
      const options = Array.from(datalist.options).filter(
        (o) => !o.disabled && o.value.trim() !== ""
      );
      if (options.length > 0) {
        prop.enum = options.map((o) => o.value.trim());
        prop.anyOf = options.map((o) => ({
          type: "string",
          const: o.value.trim(),
          title: o.textContent?.trim() || o.value.trim()
        }));
      }
    }
  }
  return prop;
}
var PLACEHOLDER_PATTERNS = /^(select|choose|pick)\b|^--+|---/i;
function isPlaceholderOption(opt) {
  if (opt.disabled)
    return true;
  if (opt.value !== "")
    return false;
  return PLACEHOLDER_PATTERNS.test(opt.text.trim());
}
function mapSelectElement(select) {
  const enumValues = [];
  const anyOf = [];
  for (const child of Array.from(select.children)) {
    if (child instanceof HTMLOptGroupElement) {
      if (child.disabled)
        continue;
      const groupLabel = child.label?.trim() ?? "";
      for (const opt of Array.from(child.children)) {
        if (!(opt instanceof HTMLOptionElement))
          continue;
        if (isPlaceholderOption(opt))
          continue;
        enumValues.push(opt.value);
        const entry = {
          type: "string",
          const: opt.value,
          title: opt.text.trim() || opt.value
        };
        if (groupLabel)
          entry.group = groupLabel;
        anyOf.push(entry);
      }
    } else if (child instanceof HTMLOptionElement) {
      if (isPlaceholderOption(child))
        continue;
      enumValues.push(child.value);
      anyOf.push({ type: "string", const: child.value, title: child.text.trim() || child.value });
    }
  }
  if (enumValues.length === 0)
    return { type: "string" };
  if (select.multiple) {
    return { type: "array", items: { type: "string", enum: enumValues } };
  }
  return { type: "string", enum: enumValues, anyOf };
}
function collectCheckboxEnum(form, name) {
  return Array.from(form.elements).filter(
    (el) => el instanceof HTMLInputElement && el.type === "checkbox" && el.name === name
  ).map((cb) => cb.value).filter((v) => v !== "" && v !== "on");
}
function collectRadioEnum(form, name) {
  const radios = Array.from(form.elements).filter(
    (el) => el instanceof HTMLInputElement && el.type === "radio" && el.name === name
  );
  return radios.map((r) => r.value).filter((v) => v !== "");
}
function collectRadioAnyOf(form, name) {
  const radios = Array.from(form.elements).filter(
    (el) => el instanceof HTMLInputElement && el.type === "radio" && el.name === name
  ).filter((r) => r.value !== "");
  return radios.map((r) => {
    const title = getRadioLabelText(r);
    return { type: "string", const: r.value, title: title || r.value };
  });
}
function ariaRoleToSchema(el, role) {
  switch (role) {
    case "checkbox":
    case "switch":
      return { type: "boolean" };
    case "spinbutton":
    case "slider": {
      const prop = { type: "number" };
      const min = el.getAttribute("aria-valuemin");
      const max = el.getAttribute("aria-valuemax");
      if (min !== null)
        prop.minimum = parseFloat(min);
      if (max !== null)
        prop.maximum = parseFloat(max);
      return prop;
    }
    case "combobox": {
      const ownedId = el.getAttribute("aria-owns") ?? el.getAttribute("aria-controls");
      if (ownedId) {
        const listbox = document.getElementById(ownedId);
        if (listbox) {
          const options = Array.from(listbox.querySelectorAll('[role="option"]')).filter(
            (o) => o.getAttribute("aria-disabled") !== "true"
          );
          if (options.length > 0) {
            const enumValues = options.map((o) => (o.getAttribute("data-value") ?? o.textContent ?? "").trim()).filter(Boolean);
            const anyOf = options.map((o) => ({
              type: "string",
              const: (o.getAttribute("data-value") ?? o.textContent ?? "").trim(),
              title: (o.textContent ?? "").trim()
            }));
            return { type: "string", enum: enumValues, anyOf };
          }
        }
      }
      return { type: "string" };
    }
    case "textbox":
    case "searchbox":
    case "radio":
    default:
      return { type: "string" };
  }
}
function getRadioLabelText(radio) {
  const parent = radio.closest("label");
  if (parent) {
    const clone = parent.cloneNode(true);
    clone.querySelectorAll("input, select, textarea, button").forEach((el) => el.remove());
    const text = clone.textContent?.trim() ?? "";
    if (text)
      return text;
  }
  if (radio.id) {
    const label = document.querySelector(`label[for="${CSS.escape(radio.id)}"]`);
    if (label) {
      const text = label.textContent?.trim() ?? "";
      if (text)
        return text;
    }
  }
  return "";
}

// src/analyzer.ts
var formIndex = 0;
function analyzeForm(form, override, packs = []) {
  const name = override?.name ?? inferToolName(form);
  const ctx = { packs, policy: createPolicy() };
  const { schema: inputSchema, fieldElements } = buildSchema(form, ctx);
  const annotations = inferAnnotations(form);
  applySensitiveAnnotations(annotations, ctx.policy, form);
  const description = withRequiresUser(override?.description ?? inferToolDescription(form), ctx.policy);
  const title = inferToolTitle(form);
  return { name, ...title && { title }, description, inputSchema, annotations, fieldElements, sensitive: ctx.policy };
}
function classifyForSchema(el, key, labelText, title, ctx) {
  if (el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio"))
    return null;
  const cls = classifyField(el, labelText, ctx.packs);
  if (cls?.action === "block") {
    if (!ctx.policy.blocked.some((b) => b.key === key)) {
      ctx.policy.blocked.push({ key, label: title || cls.rule.label, ruleId: cls.rule.id });
    }
    return "blocked";
  }
  return cls;
}
function applyClassification(prop, key, cls, ctx) {
  if (!cls)
    return;
  applyRuleToSchema(prop, cls.rule);
  ctx.policy.rules.set(key, cls.rule);
  if (cls.action === "redact")
    ctx.policy.redacted.add(key);
}
function applySensitiveAnnotations(annotations, policy, form) {
  if (!hasSensitiveFields(policy))
    return;
  if (form?.dataset["webmcpConsequential"] !== void 0)
    return;
  annotations.consequentialHint = true;
  if (form?.dataset["webmcpReadonly"] === void 0) {
    delete annotations.readOnlyHint;
    delete annotations.idempotentHint;
  }
}
function withRequiresUser(description, policy) {
  if (policy.blocked.length === 0)
    return description;
  const labels = policy.blocked.map((b) => b.label).join(", ");
  const base = description.trim();
  const sep = /[.!?]$/.test(base) ? " " : ". ";
  return `${base}${sep}The user must enter: ${labels}.`;
}
function inferToolTitle(form) {
  const raw = form.dataset["webmcpToolTitle"] || getNearestHeadingText(form) || getSubmitButtonText(form);
  return raw.replace(/\s+/g, " ").trim().slice(0, 60);
}
function inferToolName(form) {
  const nativeName = form.getAttribute("toolname");
  if (nativeName)
    return sanitizeName(nativeName);
  const explicit = form.dataset["webmcpName"];
  if (explicit)
    return sanitizeName(explicit);
  const submitText = getSubmitButtonText(form);
  if (submitText)
    return sanitizeName(submitText);
  const heading = getNearestHeadingText(form);
  if (heading)
    return sanitizeName(heading);
  if (form.id)
    return sanitizeName(form.id);
  if (form.name)
    return sanitizeName(form.name);
  if (form.action) {
    const segment = getLastPathSegment(form.action);
    if (segment)
      return sanitizeName(segment);
  }
  return `form_${++formIndex}`;
}
var MAX_TOOL_NAME_LENGTH = 30;
function sanitizeName(raw) {
  const name = raw.toLowerCase().trim().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  return truncateAtWord(name, MAX_TOOL_NAME_LENGTH) || "form";
}
function truncateAtWord(name, max) {
  if (name.length <= max)
    return name;
  const cut = name.slice(0, max);
  const lastSep = cut.lastIndexOf("_");
  return (lastSep > 0 ? cut.slice(0, lastSep) : cut).replace(/_+$/, "");
}
function getSubmitButtonText(form) {
  const buttons = [
    ...Array.from(form.querySelectorAll('button[type="submit"], button:not([type])')),
    ...Array.from(form.querySelectorAll('input[type="submit"]'))
  ];
  for (const btn of buttons) {
    const text = btn instanceof HTMLInputElement ? btn.value.trim() : btn.textContent?.trim() ?? "";
    if (text && text.length > 0 && text.length < 80)
      return text;
  }
  return "";
}
function getNearestHeadingText(form) {
  let node = form;
  while (node) {
    let sibling = node.previousElementSibling;
    while (sibling) {
      if (/^H[1-3]$/i.test(sibling.tagName)) {
        const text = sibling.textContent?.trim() ?? "";
        if (text)
          return text;
      }
      sibling = sibling.previousElementSibling;
    }
    node = node.parentElement;
    if (!node || node === document.body)
      break;
  }
  return "";
}
function getLastPathSegment(url) {
  try {
    const parsed = new URL(url, window.location.href);
    const segments = parsed.pathname.split("/").filter(Boolean);
    return segments[segments.length - 1] ?? "";
  } catch {
    return "";
  }
}
function inferToolDescription(form) {
  const nativeDesc = form.getAttribute("tooldescription");
  if (nativeDesc)
    return nativeDesc.trim();
  const explicit = form.dataset["webmcpDescription"];
  if (explicit)
    return explicit.trim();
  const legend = form.querySelector("legend");
  if (legend?.textContent?.trim())
    return legend.textContent.trim();
  const ariaLabel = form.getAttribute("aria-label");
  if (ariaLabel?.trim())
    return ariaLabel.trim();
  const describedById = form.getAttribute("aria-describedby");
  if (describedById) {
    const descEl = document.getElementById(describedById);
    if (descEl?.textContent?.trim())
      return descEl.textContent.trim();
  }
  const heading = getNearestHeadingText(form);
  const pageTitle = document.title?.trim();
  if (heading && pageTitle)
    return `${heading}: ${pageTitle}`;
  if (heading)
    return heading;
  if (pageTitle)
    return pageTitle;
  return "Submit form";
}
var READONLY_BUTTON_PATTERNS = /^(search|find|look|filter|browse|view|show|check|preview|get|fetch|retrieve|load)\b/i;
var DESTRUCTIVE_BUTTON_PATTERNS = /^(delete|remove|cancel|terminate|destroy|purge|revoke|unsubscribe|deactivate)\b/i;
var DESTRUCTIVE_URL_PATTERNS = /\/(delete|remove|cancel|destroy)\b/i;
var CONSEQUENTIAL_BUTTON_PATTERNS = /^(pay|buy|purchase|place\s+(an\s+)?order|check\s?out|complete\s+(order|purchase|payment)|confirm\s+(order|purchase|payment|booking)|book|reserve|transfer|send\s+money|donate|withdraw)\b/i;
var UNTRUSTED_CONTENT_PATTERNS = /\b(comment|comments|review|reviews|reply|replies|feedback|forum|discussion|testimonial|ticket|issue|post\s+comment|post\s+reply|leave\s+a\s+review|add\s+comment)\b/i;
var PAYMENT_FIELD_SELECTOR = 'input[autocomplete^="cc-"], input[autocomplete*=" cc-"]';
function isConsequential(submitText, destructive, root) {
  if (destructive)
    return true;
  if (submitText && CONSEQUENTIAL_BUTTON_PATTERNS.test(submitText.trim()))
    return true;
  return !!root?.querySelector(PAYMENT_FIELD_SELECTOR);
}
function hasUntrustedContentSignals(submitText, actionUrl, root) {
  if (submitText && UNTRUSTED_CONTENT_PATTERNS.test(submitText))
    return true;
  if (actionUrl && UNTRUSTED_CONTENT_PATTERNS.test(actionUrl))
    return true;
  if (!root)
    return false;
  const textareas = root.querySelectorAll('textarea, [contenteditable="true"], [role="textbox"]');
  for (const el of Array.from(textareas)) {
    const signals = [
      el.getAttribute("name"),
      el.id,
      el.getAttribute("placeholder"),
      el.getAttribute("aria-label")
    ].filter(Boolean).join(" ");
    if (signals && UNTRUSTED_CONTENT_PATTERNS.test(signals))
      return true;
  }
  return false;
}
function inferAnnotations(form) {
  const annotations = {};
  const hasPaymentFields = !!form.querySelector(PAYMENT_FIELD_SELECTOR);
  if (form.dataset["webmcpReadonly"] !== void 0) {
    annotations.readOnlyHint = form.dataset["webmcpReadonly"] !== "false";
  }
  if (form.dataset["webmcpDestructive"] !== void 0) {
    annotations.destructiveHint = form.dataset["webmcpDestructive"] !== "false";
  }
  if (form.dataset["webmcpIdempotent"] !== void 0) {
    annotations.idempotentHint = form.dataset["webmcpIdempotent"] !== "false";
  }
  if (form.dataset["webmcpOpenworld"] !== void 0) {
    annotations.openWorldHint = form.dataset["webmcpOpenworld"] !== "false";
  }
  if (form.dataset["webmcpConsequential"] !== void 0) {
    annotations.consequentialHint = form.dataset["webmcpConsequential"] !== "false";
  }
  if (form.dataset["webmcpUntrusted"] !== void 0) {
    annotations.untrustedContentHint = form.dataset["webmcpUntrusted"] !== "false";
  }
  const submitText = getSubmitButtonText(form);
  if (annotations.readOnlyHint === void 0) {
    const isGet = form.method.toLowerCase() === "get";
    const isReadLabel = submitText ? READONLY_BUTTON_PATTERNS.test(submitText.trim()) : false;
    if ((isGet || isReadLabel) && !hasPaymentFields)
      annotations.readOnlyHint = true;
  }
  if (annotations.destructiveHint === void 0) {
    const isDestructiveLabel = submitText ? DESTRUCTIVE_BUTTON_PATTERNS.test(submitText.trim()) : false;
    const isDestructiveUrl = form.action ? DESTRUCTIVE_URL_PATTERNS.test(form.action) : false;
    if (isDestructiveLabel || isDestructiveUrl)
      annotations.destructiveHint = true;
  }
  if (annotations.consequentialHint === void 0 && annotations.readOnlyHint !== true) {
    if (isConsequential(submitText, annotations.destructiveHint === true, form)) {
      annotations.consequentialHint = true;
    }
  }
  if (annotations.untrustedContentHint === void 0) {
    if (hasUntrustedContentSignals(submitText, form.action || "", form)) {
      annotations.untrustedContentHint = true;
    }
  }
  if (annotations.idempotentHint === void 0) {
    if (annotations.readOnlyHint === true || form.method.toLowerCase() === "get" && !hasPaymentFields) {
      annotations.idempotentHint = true;
    }
  }
  if (annotations.openWorldHint === void 0) {
    annotations.openWorldHint = annotations.readOnlyHint !== true;
  }
  const hasNonDefault = annotations.readOnlyHint === true || annotations.consequentialHint === true || annotations.untrustedContentHint === true || form.dataset["webmcpUntrusted"] !== void 0 || annotations.destructiveHint === true || annotations.idempotentHint === true || annotations.openWorldHint === false;
  return hasNonDefault ? annotations : {};
}
function extractDefaultValue(control) {
  if (control instanceof HTMLInputElement) {
    const type = control.type.toLowerCase();
    if (type === "checkbox")
      return control.checked ? true : void 0;
    if (type === "radio")
      return void 0;
    if (type === "number" || type === "range") {
      return control.value !== "" ? parseFloat(control.value) : void 0;
    }
    return control.value !== "" ? control.value : void 0;
  }
  if (control instanceof HTMLTextAreaElement) {
    return control.value !== "" ? control.value : void 0;
  }
  if (control instanceof HTMLSelectElement) {
    if (control.multiple) {
      const selected = Array.from(control.options).filter((o) => o.selected).map((o) => o.value);
      return selected.length > 0 ? selected : void 0;
    }
    return control.value !== "" ? control.value : void 0;
  }
  return void 0;
}
function collectShadowControls(root, visited = /* @__PURE__ */ new Set()) {
  if (visited.has(root))
    return [];
  visited.add(root);
  const results = [];
  for (const el of Array.from(root.querySelectorAll("*"))) {
    if (el.shadowRoot) {
      const found = Array.from(
        el.shadowRoot.querySelectorAll(
          "input, textarea, select"
        )
      );
      if (found.length > 0) {
        debugLog(`[auto-webmcp] shadow: found ${found.length} control(s) in ${el.tagName.toLowerCase()} shadow root:`, found.map((f) => `${f.tagName.toLowerCase()}[type=${f.type ?? "?"}][name="${f.name}"][id="${f.id}"]`));
      }
      results.push(...found, ...collectShadowControls(el.shadowRoot, visited));
    }
  }
  return results;
}
function collectFormAssociatedControls(form) {
  const controls = Array.from(form.elements).filter(
    (el) => el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement
  );
  const seen = new Set(controls);
  for (const shadowControl of collectShadowControls(form)) {
    if (!seen.has(shadowControl)) {
      controls.push(shadowControl);
      seen.add(shadowControl);
    }
  }
  return controls;
}
function buildSchema(form, ctx) {
  const properties = {};
  const required = [];
  const fieldElements = /* @__PURE__ */ new Map();
  const processedRadioGroups = /* @__PURE__ */ new Set();
  const processedCheckboxGroups = /* @__PURE__ */ new Set();
  const controls = collectFormAssociatedControls(form);
  for (const control of controls) {
    const name = control.name;
    const fieldKey = name || resolveNativeControlFallbackKey(control);
    if (!fieldKey)
      continue;
    if (control instanceof HTMLInputElement && control.type === "radio") {
      if (processedRadioGroups.has(fieldKey))
        continue;
      processedRadioGroups.add(fieldKey);
    }
    if (control instanceof HTMLInputElement && control.type === "checkbox") {
      if (processedCheckboxGroups.has(fieldKey))
        continue;
      processedCheckboxGroups.add(fieldKey);
    }
    const schemaProp = inputTypeToSchema(control);
    if (!schemaProp)
      continue;
    if (!isControlVisible(control))
      continue;
    schemaProp.title = inferFieldTitle(control);
    const sensitivity = classifyForSchema(control, fieldKey, getAssociatedLabelText(control), schemaProp.title, ctx);
    if (sensitivity === "blocked")
      continue;
    const desc = inferFieldDescription(control);
    if (desc)
      schemaProp.description = desc;
    applyClassification(schemaProp, fieldKey, sensitivity, ctx);
    const defaultVal = extractDefaultValue(control);
    if (defaultVal !== void 0)
      schemaProp.default = defaultVal;
    if (control instanceof HTMLInputElement && control.type === "radio") {
      schemaProp.enum = collectRadioEnum(form, fieldKey);
      const radioAnyOf = collectRadioAnyOf(form, fieldKey);
      if (radioAnyOf.length > 0)
        schemaProp.anyOf = radioAnyOf;
      const checkedRadio = Array.from(form.elements).find(
        (el) => el instanceof HTMLInputElement && el.type === "radio" && el.name === fieldKey && el.checked
      );
      if (checkedRadio?.value)
        schemaProp.default = checkedRadio.value;
    }
    if (control instanceof HTMLInputElement && control.type === "checkbox") {
      const checkboxValues = collectCheckboxEnum(form, fieldKey);
      if (checkboxValues.length > 1) {
        const arrayProp = {
          type: "array",
          items: { type: "string", enum: checkboxValues },
          title: schemaProp.title
        };
        if (schemaProp.description)
          arrayProp.description = schemaProp.description;
        const checkedBoxes = Array.from(form.elements).filter(
          (el) => el instanceof HTMLInputElement && el.type === "checkbox" && el.name === fieldKey && el.checked
        ).map((b) => b.value);
        if (checkedBoxes.length > 0)
          arrayProp.default = checkedBoxes;
        properties[fieldKey] = arrayProp;
        if (control.required)
          required.push(fieldKey);
        continue;
      }
    }
    properties[fieldKey] = schemaProp;
    if (!name) {
      fieldElements.set(fieldKey, control);
    }
    let isRequired = control.required;
    if (!isRequired) {
      let hostNode = control;
      while (true) {
        const root = hostNode.getRootNode();
        if (!(root instanceof ShadowRoot))
          break;
        const host = root.host;
        if (host.hasAttribute("required") || host.getAttribute("aria-required") === "true") {
          isRequired = true;
          break;
        }
        hostNode = host;
      }
    }
    if (isRequired)
      required.push(fieldKey);
  }
  const ariaControls = collectAriaControls(form);
  const processedAriaRadioGroups = /* @__PURE__ */ new Set();
  for (const { el, role, key, enumValues, enumAnyOf } of ariaControls) {
    if (properties[key])
      continue;
    if (role === "radio") {
      if (processedAriaRadioGroups.has(key))
        continue;
      processedAriaRadioGroups.add(key);
    }
    const schemaProp = ariaRoleToSchema(el, role);
    if (enumValues && enumValues.length > 0) {
      schemaProp.enum = enumValues;
      if (enumAnyOf && enumAnyOf.length > 0)
        schemaProp.anyOf = enumAnyOf;
    }
    schemaProp.title = inferAriaFieldTitle(el);
    const ariaSensitivity = classifyForSchema(el, key, schemaProp.title, schemaProp.title, ctx);
    if (ariaSensitivity === "blocked")
      continue;
    const desc = inferAriaFieldDescription(el);
    if (desc)
      schemaProp.description = desc;
    applyClassification(schemaProp, key, ariaSensitivity, ctx);
    properties[key] = schemaProp;
    fieldElements.set(key, el);
    if (el.getAttribute("aria-required") === "true") {
      required.push(key);
    }
  }
  return { schema: { "$schema": "https://json-schema.org/draft/2020-12/schema", type: "object", properties, required }, fieldElements };
}
var AUTO_GENERATED_ID_RE = /^_r_[0-9a-z]+_$|^:[a-z0-9]+:$/i;
function resolveNativeControlFallbackKey(control) {
  const el = control;
  if (el.dataset["webmcpName"])
    return sanitizeName(el.dataset["webmcpName"]);
  if (control.id && !AUTO_GENERATED_ID_RE.test(control.id))
    return sanitizeName(control.id);
  const label = control.getAttribute("aria-label");
  if (label)
    return sanitizeName(label);
  if ((control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement) && control.placeholder?.trim()) {
    return sanitizeName(control.placeholder.trim());
  }
  const hostKey = resolveShadowHostKey(control);
  if (hostKey)
    return hostKey;
  if (control instanceof HTMLInputElement && control.type !== "text") {
    return control.type;
  }
  return null;
}
function resolveShadowHostKey(el) {
  let node = el;
  while (true) {
    const root = node.getRootNode();
    if (!(root instanceof ShadowRoot))
      break;
    const host = root.host;
    const fieldName = host.getAttribute("field-name");
    if (fieldName) {
      debugLog("[auto-webmcp] shadow host key: field-name=", fieldName);
      return sanitizeName(fieldName);
    }
    const hostLabel = host.getAttribute("label") || host.getAttribute("aria-label");
    if (hostLabel) {
      debugLog("[auto-webmcp] shadow host key: label=", hostLabel);
      return sanitizeName(hostLabel);
    }
    const hostName = host.getAttribute("name");
    if (hostName) {
      debugLog("[auto-webmcp] shadow host key: name=", hostName);
      return sanitizeName(hostName);
    }
    node = host;
  }
  return null;
}
function resolveAriaElementKey(el) {
  if (el.dataset["webmcpName"])
    return sanitizeName(el.dataset["webmcpName"]);
  if (el.id && !AUTO_GENERATED_ID_RE.test(el.id))
    return sanitizeName(el.id);
  const label = el.getAttribute("aria-label");
  if (label)
    return sanitizeName(label);
  const placeholder = el.getAttribute("placeholder");
  if (placeholder)
    return sanitizeName(placeholder);
  return null;
}
function collectAriaControls(form) {
  const selector = ARIA_ROLES_TO_SCAN.map((r) => `[role="${r}"]`).join(", ");
  const rawResults = [];
  for (const el of Array.from(form.querySelectorAll(selector))) {
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement)
      continue;
    if (el.getAttribute("aria-hidden") === "true" || el.hidden)
      continue;
    const role = el.getAttribute("role");
    const key = resolveAriaFieldKey(el);
    if (!key)
      continue;
    rawResults.push({ el, role, key });
  }
  const radioEntries = rawResults.filter((e) => e.role === "radio");
  const nonRadioEntries = rawResults.filter((e) => e.role !== "radio");
  const radioGroupMap = /* @__PURE__ */ new Map();
  const ungroupedRadios = [];
  for (const entry of radioEntries) {
    const group = entry.el.closest('[role="radiogroup"]');
    if (group) {
      if (!radioGroupMap.has(group))
        radioGroupMap.set(group, []);
      radioGroupMap.get(group).push(entry.el);
    } else {
      ungroupedRadios.push(entry);
    }
  }
  const groupedEntries = [];
  for (const [group, members] of radioGroupMap) {
    const groupKey = resolveAriaFieldKey(group);
    if (!groupKey)
      continue;
    const enumValues = members.map((el) => (el.getAttribute("data-value") ?? el.getAttribute("aria-label") ?? el.textContent ?? "").trim()).filter(Boolean);
    const enumAnyOf = members.map((el) => {
      const val = (el.getAttribute("data-value") ?? el.getAttribute("aria-label") ?? el.textContent ?? "").trim();
      const title = (el.getAttribute("aria-label") ?? el.textContent ?? "").trim();
      return { type: "string", const: val, title: title || val };
    }).filter((e) => e.const !== "");
    if (enumValues.length > 0) {
      groupedEntries.push({ el: group, role: "radio", key: groupKey, enumValues, enumAnyOf });
    }
  }
  return [...nonRadioEntries, ...groupedEntries, ...ungroupedRadios];
}
function resolveAriaFieldKey(el) {
  const htmlEl = el;
  if (htmlEl.dataset?.["webmcpName"])
    return sanitizeName(htmlEl.dataset["webmcpName"]);
  if (el.id)
    return sanitizeName(el.id);
  const label = el.getAttribute("aria-label");
  if (label)
    return sanitizeName(label);
  const labelledById = el.getAttribute("aria-labelledby");
  if (labelledById) {
    const text = document.getElementById(labelledById)?.textContent?.trim();
    if (text)
      return sanitizeName(text);
  }
  return null;
}
function inferAriaFieldTitle(el) {
  const htmlEl = el;
  if (htmlEl.dataset?.["webmcpTitle"])
    return htmlEl.dataset["webmcpTitle"];
  const label = el.getAttribute("aria-label");
  if (label)
    return label.trim();
  const labelledById = el.getAttribute("aria-labelledby");
  if (labelledById) {
    const text = document.getElementById(labelledById)?.textContent?.trim();
    if (text)
      return text;
  }
  if (el.id)
    return humanizeName(el.id);
  return "";
}
function inferAriaFieldDescription(el) {
  const nativeParamDesc = el.getAttribute("toolparamdescription");
  if (nativeParamDesc)
    return nativeParamDesc.trim();
  const htmlEl = el;
  if (htmlEl.dataset?.["webmcpDescription"])
    return htmlEl.dataset["webmcpDescription"];
  const ariaDesc = el.getAttribute("aria-description");
  if (ariaDesc)
    return ariaDesc;
  const describedById = el.getAttribute("aria-describedby");
  if (describedById) {
    const text = document.getElementById(describedById)?.textContent?.trim();
    if (text)
      return text;
  }
  const placeholder = el.getAttribute("placeholder") ?? el.dataset?.["placeholder"];
  if (placeholder)
    return placeholder.trim();
  return "";
}
function inferFieldTitle(control) {
  if ("dataset" in control && control.dataset["webmcpTitle"]) {
    return control.dataset["webmcpTitle"];
  }
  const labelText = getAssociatedLabelText(control);
  if (labelText)
    return labelText;
  if (control.name)
    return humanizeName(control.name);
  if (control.id)
    return humanizeName(control.id);
  if ((control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement) && control.placeholder?.trim()) {
    return control.placeholder.trim();
  }
  return "";
}
function inferFieldDescription(control) {
  const nativeParamDesc = control.getAttribute("toolparamdescription");
  if (nativeParamDesc)
    return nativeParamDesc.trim();
  const el = control;
  if (el.dataset["webmcpDescription"])
    return el.dataset["webmcpDescription"];
  const ariaDesc = control.getAttribute("aria-description");
  if (ariaDesc)
    return ariaDesc;
  const describedById = control.getAttribute("aria-describedby");
  if (describedById) {
    const descEl = document.getElementById(describedById);
    if (descEl?.textContent?.trim())
      return descEl.textContent.trim();
  }
  if (control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement) {
    const ph = control.placeholder?.trim();
    if (ph && ph.length > 0)
      return ph;
  }
  return "";
}
function getAssociatedLabelText(control) {
  if (control.id) {
    const label = document.querySelector(`label[for="${CSS.escape(control.id)}"]`);
    if (label) {
      const text = labelTextWithoutNested(label);
      if (text)
        return text;
    }
  }
  const ownRoot = control.getRootNode();
  if (ownRoot instanceof ShadowRoot) {
    if (control.id) {
      const shadowLabel = ownRoot.querySelector(`label[for="${CSS.escape(control.id)}"]`);
      if (shadowLabel) {
        const text = labelTextWithoutNested(shadowLabel);
        if (text)
          return text;
      }
    }
    const anyLabel = ownRoot.querySelector("label");
    if (anyLabel) {
      const text = labelTextWithoutNested(anyLabel);
      if (text)
        return text;
    }
  }
  const parent = control.closest("label");
  if (parent) {
    const text = labelTextWithoutNested(parent);
    if (text)
      return text;
  }
  let node = control;
  while (true) {
    const root = node.getRootNode();
    if (!(root instanceof ShadowRoot))
      break;
    const host = root.host;
    const hostLabel = host.getAttribute("label") || host.getAttribute("aria-label");
    if (hostLabel)
      return hostLabel;
    node = host;
  }
  return "";
}
function labelTextWithoutNested(label) {
  const clone = label.cloneNode(true);
  clone.querySelectorAll("input, select, textarea, button").forEach((el) => el.remove());
  return clone.textContent?.trim() ?? "";
}
function humanizeName(raw) {
  return raw.replace(/[-_]/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").trim().replace(/\b\w/g, (c) => c.toUpperCase());
}
function isControlVisible(el) {
  const style = window.getComputedStyle(el);
  if (style.display === "none")
    return false;
  if (style.visibility === "hidden")
    return false;
  if (el.offsetParent === null && style.position !== "fixed")
    return false;
  let node = el;
  while (node && node !== document.body) {
    if (node.getAttribute("aria-hidden") === "true")
      return false;
    node = node.parentElement;
  }
  if (el.closest("fieldset")?.disabled)
    return false;
  return true;
}
function analyzeOrphanInputGroup(container, inputs, submitBtn, packs = []) {
  const name = inferOrphanToolName(container, submitBtn);
  const ctx = { packs, policy: createPolicy() };
  const { schema: inputSchema, fieldElements } = buildSchemaFromInputs(inputs, ctx);
  const annotations = inferOrphanAnnotations(container, submitBtn);
  applySensitiveAnnotations(annotations, ctx.policy);
  const description = withRequiresUser(inferOrphanToolDescription(container), ctx.policy);
  const title = inferOrphanToolTitle(container, submitBtn);
  return { name, ...title && { title }, description, inputSchema, annotations, fieldElements, sensitive: ctx.policy };
}
function inferOrphanToolTitle(container, submitBtn) {
  const submitText = submitBtn instanceof HTMLInputElement ? submitBtn.value.trim() : submitBtn?.textContent?.trim() ?? "";
  const raw = (container instanceof HTMLElement ? container.dataset["webmcpToolTitle"] : "") || getNearestHeadingTextFrom(container) || submitText;
  return raw.replace(/\s+/g, " ").trim().slice(0, 60);
}
function inferOrphanAnnotations(container, submitBtn) {
  const annotations = {};
  const submitText = submitBtn instanceof HTMLInputElement ? submitBtn.value.trim() : submitBtn?.textContent?.trim() ?? "";
  if (container instanceof HTMLElement && container.dataset["webmcpUntrusted"] !== void 0) {
    annotations.untrustedContentHint = container.dataset["webmcpUntrusted"] !== "false";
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
  if (annotations.untrustedContentHint === void 0 && hasUntrustedContentSignals(submitText, "", container)) {
    annotations.untrustedContentHint = true;
  }
  if (annotations.readOnlyHint !== true) {
    annotations.openWorldHint = true;
  }
  const hasNonDefault = annotations.readOnlyHint === true || annotations.consequentialHint === true || annotations.untrustedContentHint === true || annotations.destructiveHint === true || annotations.idempotentHint === true || annotations.openWorldHint === false;
  return hasNonDefault ? annotations : {};
}
function inferOrphanToolName(container, submitBtn) {
  if (submitBtn) {
    const text = submitBtn instanceof HTMLInputElement ? submitBtn.value.trim() : submitBtn.textContent?.trim() ?? "";
    if (text && text.length > 0 && text.length < 80)
      return sanitizeName(text);
  }
  const heading = getNearestHeadingTextFrom(container);
  if (heading)
    return sanitizeName(heading);
  const title = document.title?.trim();
  if (title)
    return sanitizeName(title);
  return `form_${++formIndex}`;
}
function inferOrphanToolDescription(container) {
  const heading = getNearestHeadingTextFrom(container);
  const pageTitle = document.title?.trim();
  if (heading && pageTitle && heading !== pageTitle)
    return `${heading} on ${pageTitle}`;
  if (heading)
    return heading;
  if (pageTitle)
    return pageTitle;
  return "Submit form";
}
function getNearestHeadingTextFrom(el) {
  const inner = el.querySelector("h1, h2, h3");
  if (inner?.textContent?.trim())
    return inner.textContent.trim();
  let node = el;
  while (node) {
    let sibling = node.previousElementSibling;
    while (sibling) {
      if (/^H[1-3]$/i.test(sibling.tagName)) {
        const text = sibling.textContent?.trim() ?? "";
        if (text)
          return text;
      }
      sibling = sibling.previousElementSibling;
    }
    node = node.parentElement;
    if (!node || node === document.body)
      break;
  }
  return "";
}
function buildSchemaFromInputs(inputs, ctx) {
  const properties = {};
  const required = [];
  const fieldElements = /* @__PURE__ */ new Map();
  const processedRadioGroups = /* @__PURE__ */ new Set();
  const processedCheckboxGroups = /* @__PURE__ */ new Set();
  for (const control of inputs) {
    if (!(control instanceof HTMLInputElement) && !(control instanceof HTMLTextAreaElement) && !(control instanceof HTMLSelectElement)) {
      const fieldKey2 = resolveAriaElementKey(control);
      if (!fieldKey2)
        continue;
      if (!isControlVisible(control))
        continue;
      const prop = { type: "string" };
      prop.title = control.getAttribute("aria-label") ?? fieldKey2;
      const editableSensitivity = classifyForSchema(control, fieldKey2, prop.title, prop.title, ctx);
      if (editableSensitivity === "blocked")
        continue;
      applyClassification(prop, fieldKey2, editableSensitivity, ctx);
      const desc2 = control.getAttribute("aria-description") ?? control.getAttribute("aria-describedby") ? null : null;
      if (desc2)
        prop.description = desc2;
      properties[fieldKey2] = prop;
      fieldElements.set(fieldKey2, control);
      required.push(fieldKey2);
      continue;
    }
    const rawName = control.name;
    const fieldKey = (rawName ? sanitizeName(rawName) : null) || resolveNativeControlFallbackKey(control);
    if (!fieldKey)
      continue;
    if (control instanceof HTMLInputElement && control.type === "radio") {
      if (processedRadioGroups.has(fieldKey))
        continue;
      processedRadioGroups.add(fieldKey);
    }
    if (control instanceof HTMLInputElement && control.type === "checkbox") {
      if (processedCheckboxGroups.has(fieldKey))
        continue;
      processedCheckboxGroups.add(fieldKey);
    }
    const schemaProp = inputTypeToSchema(control);
    if (!schemaProp)
      continue;
    if (!isControlVisible(control))
      continue;
    schemaProp.title = inferFieldTitle(control);
    const sensitivity = classifyForSchema(control, fieldKey, getAssociatedLabelText(control), schemaProp.title, ctx);
    if (sensitivity === "blocked")
      continue;
    const desc = inferFieldDescription(control);
    if (desc)
      schemaProp.description = desc;
    applyClassification(schemaProp, fieldKey, sensitivity, ctx);
    if (control instanceof HTMLInputElement && control.type === "checkbox") {
      const checkboxValues = inputs.filter((i) => i instanceof HTMLInputElement && i.type === "checkbox" && i.name === fieldKey).map((cb) => cb.value).filter((v) => v !== "" && v !== "on");
      if (checkboxValues.length > 1) {
        const arrayProp = {
          type: "array",
          items: { type: "string", enum: checkboxValues },
          title: schemaProp.title
        };
        if (schemaProp.description)
          arrayProp.description = schemaProp.description;
        properties[fieldKey] = arrayProp;
        if (control.required)
          required.push(fieldKey);
        continue;
      }
    }
    properties[fieldKey] = schemaProp;
    if (!rawName)
      fieldElements.set(fieldKey, control);
    if (control.required)
      required.push(fieldKey);
  }
  return { schema: { "$schema": "https://json-schema.org/draft/2020-12/schema", type: "object", properties, required }, fieldElements };
}

// src/registry.ts
var registeredTools = /* @__PURE__ */ new Map();
var registrationControllers = /* @__PURE__ */ new Map();
function resolveBackend() {
  if (typeof window !== "undefined" && window.toolManager) {
    return { ctx: window.toolManager, kind: "toolManager" };
  }
  if (typeof document !== "undefined" && document.modelContext) {
    return { ctx: document.modelContext, kind: "modelContext" };
  }
  if (typeof navigator !== "undefined" && navigator.modelContext) {
    return { ctx: navigator.modelContext, kind: "modelContext" };
  }
  return null;
}
function getModelContext() {
  return resolveBackend()?.ctx ?? null;
}
function isWebMCPSupported() {
  return resolveBackend() !== null;
}
function waitForToolsUntil(promise) {
  const ctx = getModelContext();
  if (!ctx || typeof ctx.waitForToolsUntil !== "function")
    return;
  try {
    ctx.waitForToolsUntil(promise.catch(() => void 0));
  } catch {
  }
}
function dispatchModelContextEvent(type, toolName) {
  const makeEvent = () => {
    const ev = new CustomEvent(type, { detail: { toolName } });
    Object.defineProperty(ev, "toolName", { value: toolName, enumerable: true });
    return ev;
  };
  const ctx = getModelContext();
  if (ctx && typeof ctx.dispatchEvent === "function") {
    try {
      ctx.dispatchEvent(makeEvent());
    } catch {
    }
  }
  if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
    window.dispatchEvent(makeEvent());
  }
}
function toToolManagerPayload(toolDef) {
  const naturalLanguageProperties = {
    description: toolDef.description,
    inputSchema: toolDef.inputSchema
  };
  if (toolDef.outputSchema)
    naturalLanguageProperties.outputSchema = toolDef.outputSchema;
  if (toolDef.annotations && Object.keys(toolDef.annotations).length > 0) {
    naturalLanguageProperties.annotations = toolDef.annotations;
  }
  const payload = {
    name: toolDef.name,
    naturalLanguageProperties,
    execute: toolDef.execute
  };
  if (toolDef.title)
    payload.title = toolDef.title;
  return payload;
}
async function registerToolDefinition(toolDef, debug = false) {
  const backend = resolveBackend();
  if (!backend)
    return null;
  const { ctx, kind } = backend;
  const payload = kind === "toolManager" ? toToolManagerPayload(toolDef) : toolDef;
  const controller = new AbortController();
  try {
    await ctx.registerTool(payload, { signal: controller.signal });
    return controller;
  } catch (err) {
    if (isDuplicateNameError(err) && typeof ctx.unregisterTool === "function") {
      try {
        await ctx.unregisterTool(toolDef.name);
        await ctx.registerTool(payload, { signal: controller.signal });
        return controller;
      } catch (retryErr) {
        err = retryErr;
      }
    }
    if (debug)
      warnRegistrationError(toolDef.name, err);
    return null;
  }
}
async function unregisterToolDefinition(name, controller) {
  controller?.abort();
  try {
    await getModelContext()?.unregisterTool?.(name);
  } catch {
  }
}
function isDuplicateNameError(err) {
  return err instanceof DOMException && err.name === "InvalidStateError";
}
function warnRegistrationError(name, err) {
  const kind = err instanceof DOMException ? err.name : "";
  const hint = kind === "NotAllowedError" ? ' The "tools" Permissions Policy blocks this document (cross-origin iframes need allow="tools").' : kind === "SecurityError" ? " WebMCP requires an origin-keyed agent cluster (is document.domain set?)." : kind === "InvalidStateError" ? " Check for a duplicate name, an invalid name (allowed: A-Z a-z 0-9 _ - .), or an empty description." : "";
  console.warn(`[auto-webmcp] registerTool("${name}") failed: ${String(err)}.${hint}`);
}
var FORM_OUTPUT_SCHEMA = {
  type: "object",
  properties: {
    content: {
      type: "array",
      items: {
        type: "object",
        properties: {
          type: { type: "string", const: "text" },
          text: { type: "string" }
        },
        required: ["type", "text"]
      }
    }
  },
  required: ["content"]
};
async function registerFormTool(form, metadata, execute, debug = false) {
  const backend = resolveBackend();
  if (!backend)
    return;
  if (registeredTools.has(form)) {
    await unregisterFormTool(form);
  }
  const toolDef = {
    name: metadata.name,
    description: metadata.description,
    inputSchema: metadata.inputSchema,
    execute
  };
  if (backend.kind === "toolManager")
    toolDef.outputSchema = FORM_OUTPUT_SCHEMA;
  if (metadata.title)
    toolDef.title = metadata.title;
  if (metadata.annotations && Object.keys(metadata.annotations).length > 0) {
    toolDef.annotations = metadata.annotations;
  }
  const controller = await registerToolDefinition(toolDef, debug);
  if (controller)
    registrationControllers.set(form, controller);
  registeredTools.set(form, metadata.name);
}
async function unregisterFormTool(form) {
  const name = registeredTools.get(form);
  if (!name)
    return;
  await unregisterToolDefinition(name, registrationControllers.get(form));
  registrationControllers.delete(form);
  registeredTools.delete(form);
}
function getRegisteredToolName(form) {
  return registeredTools.get(form);
}
function getAllRegisteredTools() {
  return Array.from(registeredTools.entries()).map(([form, name]) => ({ form, name }));
}
async function unregisterAll() {
  const entries = Array.from(registeredTools.entries());
  await Promise.all(entries.map(([form]) => unregisterFormTool(form)));
}

// src/interceptor.ts
function cancelledResult(toolName, reason) {
  dispatchModelContextEvent("toolcancel", toolName);
  const structured = {
    status: "cancelled",
    filled_fields: {},
    skipped_fields: [],
    missing_required: [],
    warnings: []
  };
  return {
    content: [
      { type: "text", text: `Cancelled "${toolName}": ${reason}.` },
      { type: "text", text: JSON.stringify(structured) }
    ]
  };
}
var agentPolicies = /* @__PURE__ */ new WeakMap();
function sanitizeFor(form, values) {
  const entry = agentPolicies.get(form);
  return entry ? sanitizeValues(values, entry.exposed, entry.policy) : values;
}
function requiresUserField(form) {
  const blocked = agentPolicies.get(form)?.policy?.blocked ?? [];
  return blocked.length > 0 ? { requires_user: blocked.map((b) => b.label) } : {};
}
var pendingExecutions = /* @__PURE__ */ new WeakMap();
var lastParams = /* @__PURE__ */ new WeakMap();
var formFieldElements = /* @__PURE__ */ new WeakMap();
var pendingWarnings = /* @__PURE__ */ new WeakMap();
var pendingFillWarnings = /* @__PURE__ */ new WeakMap();
var lastFilledSnapshot = /* @__PURE__ */ new WeakMap();
var preFillValues = /* @__PURE__ */ new WeakMap();
var _inputValueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
var _textareaValueSetter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
var _checkedSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "checked")?.set;
function normalizeAliasKey(raw) {
  return raw.toLowerCase().replace(/[^a-z0-9]+/g, "");
}
function addAlias(index, alias, schemaKey) {
  if (!alias)
    return;
  const normalized = normalizeAliasKey(alias);
  if (!normalized)
    return;
  if (!index.has(normalized))
    index.set(normalized, /* @__PURE__ */ new Set());
  index.get(normalized).add(schemaKey);
}
function buildAliasIndex(form, metadata) {
  const index = /* @__PURE__ */ new Map();
  const properties = metadata?.inputSchema?.properties ?? {};
  for (const [schemaKey, prop] of Object.entries(properties)) {
    addAlias(index, schemaKey, schemaKey);
    addAlias(index, schemaKey.replace(/_/g, " "), schemaKey);
    addAlias(index, prop.title, schemaKey);
    const nativeEl = findNativeField(form, schemaKey);
    const mappedEl = metadata?.fieldElements?.get(schemaKey);
    const el = nativeEl ?? mappedEl ?? null;
    if (!el)
      continue;
    const htmlEl = el;
    addAlias(index, htmlEl.getAttribute("id"), schemaKey);
    addAlias(index, htmlEl.getAttribute("name"), schemaKey);
    addAlias(index, htmlEl.getAttribute("aria-label"), schemaKey);
    addAlias(index, htmlEl.getAttribute("placeholder"), schemaKey);
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) {
      for (const label of Array.from(el.labels ?? [])) {
        addAlias(index, label.textContent?.trim(), schemaKey);
      }
    }
  }
  return index;
}
function resolveParamsForSchema(form, params, metadata, config) {
  const resolved = {};
  const warnings = [];
  const properties = metadata?.inputSchema?.properties ?? {};
  const aliasEnabled = config.paramBinding.enableAliasResolution;
  for (const [key, value] of Object.entries(params)) {
    if (key in properties)
      resolved[key] = value;
  }
  if (!aliasEnabled)
    return { resolved, warnings };
  const aliasIndex = buildAliasIndex(form, metadata);
  for (const [rawKey, value] of Object.entries(params)) {
    if (rawKey in properties)
      continue;
    const candidates = aliasIndex.get(normalizeAliasKey(rawKey));
    if (!candidates || candidates.size !== 1)
      continue;
    const target = Array.from(candidates)[0];
    if (!target || target in resolved)
      continue;
    resolved[target] = value;
    warnings.push({
      field: target,
      type: "alias_resolved",
      original: rawKey,
      message: `resolved "${rawKey}" to schema field "${target}"`
    });
  }
  return { resolved, warnings };
}
function checkFieldFormats(params, policy) {
  if (!policy)
    return [];
  const warnings = [];
  for (const [key, value] of Object.entries(params)) {
    const rule = policy.rules.get(key);
    if (!rule?.validate || typeof value !== "string" || value === "")
      continue;
    if (!rule.validate(value)) {
      warnings.push({ field: key, type: "invalid_format", message: `"${key}" does not look like a valid ${rule.label}` });
    }
  }
  return warnings;
}
function collectInvalidFieldWarnings(form) {
  const warnings = [];
  const controls = Array.from(form.elements).filter(
    (el) => el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement
  );
  for (const control of controls) {
    if (!control.willValidate)
      continue;
    if (control.checkValidity())
      continue;
    const field = control.name || control.id || control.getAttribute("aria-label") || "unknown_field";
    warnings.push({
      field,
      type: "blocked_submit",
      message: control.validationMessage || `field "${field}" failed validation`
    });
  }
  return warnings;
}
function captureCurrentValues(form) {
  const result = {};
  try {
    const data = new FormData(form);
    for (const [key, val] of data.entries()) {
      if (result[key] !== void 0) {
        const existing = result[key];
        result[key] = Array.isArray(existing) ? [...existing, val] : [existing, val];
      } else {
        result[key] = val;
      }
    }
  } catch {
  }
  return sanitizeFor(form, result);
}
function collectValidationErrors(form) {
  const errors = [];
  for (const control of Array.from(form.elements)) {
    if (!(control instanceof HTMLInputElement) && !(control instanceof HTMLTextAreaElement) && !(control instanceof HTMLSelectElement))
      continue;
    if (!control.willValidate || control.checkValidity())
      continue;
    const field = control.name || control.id || control.getAttribute("aria-label") || "unknown_field";
    const v = control.validity;
    const constraint = v.valueMissing ? "valueMissing" : v.typeMismatch ? "typeMismatch" : v.patternMismatch ? "patternMismatch" : v.tooLong ? "tooLong" : v.tooShort ? "tooShort" : v.rangeUnderflow ? "rangeUnderflow" : v.rangeOverflow ? "rangeOverflow" : v.stepMismatch ? "stepMismatch" : v.customError ? "customError" : "badInput";
    errors.push({ field, constraint, message: control.validationMessage || `field "${field}" failed validation` });
  }
  return errors;
}
function buildExecuteHandler(form, config, toolName, metadata) {
  if (metadata?.fieldElements) {
    formFieldElements.set(form, metadata.fieldElements);
  }
  if (metadata) {
    agentPolicies.set(form, {
      exposed: new Set(Object.keys(metadata.inputSchema.properties)),
      ...metadata.sensitive && { policy: metadata.sensitive }
    });
  }
  attachSubmitInterceptor(form, toolName);
  return async (params, options) => {
    const execOptions = options ?? void 0;
    const signal = execOptions?.signal instanceof AbortSignal ? execOptions.signal : void 0;
    if (signal?.aborted)
      return cancelledResult(toolName, "aborted by the agent");
    const annotations = metadata?.annotations;
    const isHighStakes = annotations?.consequentialHint === true || annotations?.destructiveHint === true;
    if (config.autoSubmit && isHighStakes && typeof execOptions?.requestUserInteraction === "function") {
      const approved = await execOptions.requestUserInteraction(async () => {
        return new Promise((resolve) => {
          const ok = window.confirm(`Agent requested a high-stakes action via "${toolName}". Continue?`);
          resolve(ok);
        });
      });
      if (!approved)
        return cancelledResult(toolName, "declined by user");
    }
    pendingFillWarnings.set(form, []);
    pendingWarnings.delete(form);
    const existingSnapshot = captureCurrentValues(form);
    preFillValues.set(form, existingSnapshot);
    const { resolved: resolvedParams, warnings: aliasWarnings } = resolveParamsForSchema(
      form,
      params,
      metadata,
      config
    );
    if (aliasWarnings.length > 0) {
      pendingFillWarnings.set(form, [...pendingFillWarnings.get(form) ?? [], ...aliasWarnings]);
    }
    const formatWarnings = checkFieldFormats(resolvedParams, metadata?.sensitive);
    if (formatWarnings.length > 0) {
      pendingFillWarnings.set(form, [...pendingFillWarnings.get(form) ?? [], ...formatWarnings]);
    }
    let paramsToFill = resolvedParams;
    if (config.preserveExisting) {
      const preserved = [];
      paramsToFill = Object.fromEntries(
        Object.entries(resolvedParams).filter(([key]) => {
          const current = existingSnapshot[key];
          const hasValue = current !== void 0 && current !== "" && current !== null;
          if (hasValue) {
            preserved.push({
              field: key,
              type: "not_filled",
              message: `field "${key}" already has a value and preserveExisting is enabled`
            });
          }
          return !hasValue;
        })
      );
      if (preserved.length > 0) {
        pendingFillWarnings.set(form, [...pendingFillWarnings.get(form) ?? [], ...preserved]);
      }
    }
    fillFormFields(form, paramsToFill);
    const missingNow = getMissingRequired(metadata, resolvedParams);
    if (missingNow.length > 0)
      pendingWarnings.set(form, missingNow);
    dispatchModelContextEvent("toolactivated", toolName);
    return new Promise((resolve, reject) => {
      const timeoutMs = config.execution.timeoutMs;
      const timeoutId = setTimeout(() => {
        const pending = pendingExecutions.get(form);
        if (!pending)
          return;
        pendingExecutions.delete(form);
        const timedOutState = config.autoSubmit || form.hasAttribute("toolautosubmit") || form.dataset["webmcpAutosubmit"] !== void 0 ? "timed_out" : "awaiting_user_action";
        const warn = {
          field: "__form__",
          type: "timeout",
          message: timedOutState === "timed_out" ? `tool execution timed out after ${timeoutMs}ms` : `waiting for user submit (timed out after ${timeoutMs}ms)`
        };
        const _existingValsTimeout = preFillValues.get(form);
        const structured = {
          status: timedOutState,
          filled_fields: serializeFormData(form, lastParams.get(form), formFieldElements.get(form)),
          skipped_fields: [],
          missing_required: pendingWarnings.get(form) ?? [],
          warnings: [...pendingFillWarnings.get(form) ?? [], warn],
          ..._existingValsTimeout !== void 0 && { existing_values: _existingValsTimeout },
          ...requiresUserField(form)
        };
        pendingWarnings.delete(form);
        pendingFillWarnings.delete(form);
        lastFilledSnapshot.delete(form);
        preFillValues.delete(form);
        resolve({
          content: [
            { type: "text", text: warn.message },
            { type: "text", text: JSON.stringify(structured) }
          ]
        });
      }, timeoutMs);
      pendingExecutions.set(form, { resolve, reject, timeoutId });
      signal?.addEventListener("abort", () => {
        const pending = pendingExecutions.get(form);
        if (!pending || pending.resolve !== resolve)
          return;
        if (pending.timeoutId)
          clearTimeout(pending.timeoutId);
        pendingExecutions.delete(form);
        pendingWarnings.delete(form);
        pendingFillWarnings.delete(form);
        lastFilledSnapshot.delete(form);
        preFillValues.delete(form);
        resolve(cancelledResult(toolName, "aborted by the agent"));
      }, { once: true });
      if (config.autoSubmit || form.hasAttribute("toolautosubmit") || form.dataset["webmcpAutosubmit"] !== void 0) {
        waitForDomStable(form).then(async () => {
          try {
            fillFormFields(form, resolvedParams);
            for (let attempt = 0; attempt < 2; attempt++) {
              const reset = getResetFields(form, resolvedParams, formFieldElements.get(form));
              if (reset.length === 0)
                break;
              fillFormFields(form, resolvedParams);
              await waitForDomStable(form, 400, 100);
            }
            let submitForm = form;
            if (!form.isConnected) {
              const liveBtn = document.querySelector(
                'button[type="submit"]:not([disabled]), input[type="submit"]:not([disabled])'
              );
              const found = liveBtn?.closest("form");
              if (found) {
                submitForm = found;
                const pending = pendingExecutions.get(form);
                const nextPending = pending?.timeoutId ? { resolve, reject, timeoutId: pending.timeoutId } : { resolve, reject };
                pendingExecutions.set(submitForm, nextPending);
                const formPolicy = agentPolicies.get(form);
                if (formPolicy)
                  agentPolicies.set(submitForm, formPolicy);
                attachSubmitInterceptor(submitForm, toolName);
              }
            }
            if (submitForm !== form && pendingWarnings.has(form)) {
              pendingWarnings.set(submitForm, pendingWarnings.get(form));
              pendingWarnings.delete(form);
            }
            if (!submitForm.checkValidity()) {
              const pending = pendingExecutions.get(submitForm) ?? pendingExecutions.get(form);
              if (pending) {
                if (pending.timeoutId)
                  clearTimeout(pending.timeoutId);
                pendingExecutions.delete(submitForm);
                pendingExecutions.delete(form);
                const warnings = [
                  ...pendingFillWarnings.get(submitForm) ?? pendingFillWarnings.get(form) ?? [],
                  ...collectInvalidFieldWarnings(submitForm)
                ];
                pendingFillWarnings.delete(submitForm);
                pendingFillWarnings.delete(form);
                const _existingValsBlocked = preFillValues.get(form);
                const structured = {
                  status: "blocked_invalid",
                  filled_fields: serializeFormData(submitForm, lastParams.get(submitForm) ?? lastParams.get(form), formFieldElements.get(submitForm) ?? formFieldElements.get(form)),
                  skipped_fields: [],
                  missing_required: pendingWarnings.get(submitForm) ?? pendingWarnings.get(form) ?? [],
                  warnings,
                  validation_errors: collectValidationErrors(submitForm),
                  ..._existingValsBlocked !== void 0 && { existing_values: _existingValsBlocked },
                  ...requiresUserField(form)
                };
                pendingWarnings.delete(submitForm);
                pendingWarnings.delete(form);
                lastFilledSnapshot.delete(submitForm);
                lastFilledSnapshot.delete(form);
                preFillValues.delete(form);
                const valErrors = structured.validation_errors ?? [];
                const valSummary = valErrors.length > 0 ? ` Fix: ${valErrors.map((e) => `"${e.field}" (${e.message})`).join("; ")}.` : "";
                resolve({
                  content: [
                    { type: "text", text: `Form blocked by validation.${valSummary}` },
                    { type: "text", text: JSON.stringify(structured) }
                  ]
                });
              }
              return;
            }
            submitForm.requestSubmit();
          } catch (err) {
            reject(err instanceof Error ? err : new Error(String(err)));
          }
        });
      }
    });
  };
}
function attachSubmitInterceptor(form, toolName) {
  if (form["__awmcp_intercepted"])
    return;
  form["__awmcp_intercepted"] = true;
  form.addEventListener("submit", (e) => {
    const pending = pendingExecutions.get(form);
    if (!pending)
      return;
    const { resolve } = pending;
    if (pending.timeoutId)
      clearTimeout(pending.timeoutId);
    pendingExecutions.delete(form);
    const formData = serializeFormData(form, lastParams.get(form), formFieldElements.get(form));
    const existingVals = preFillValues.get(form);
    lastFilledSnapshot.delete(form);
    preFillValues.delete(form);
    const missingRequired = pendingWarnings.get(form) ?? [];
    pendingWarnings.delete(form);
    const fillWarnings = pendingFillWarnings.get(form) ?? [];
    pendingFillWarnings.delete(form);
    const skippedFields = fillWarnings.filter((w) => w.type === "not_filled").map((w) => w.field);
    const structured = {
      status: missingRequired.length > 0 || skippedFields.length > 0 ? "partial" : "success",
      filled_fields: formData,
      skipped_fields: skippedFields,
      missing_required: missingRequired,
      warnings: [
        ...missingRequired.map((f) => ({
          field: f,
          type: "missing_required",
          message: `required field "${f}" was not provided`
        })),
        ...fillWarnings
      ],
      ...existingVals !== void 0 && { existing_values: existingVals },
      ...requiresUserField(form)
    };
    const notFilledFields = fillWarnings.filter((w) => w.type === "not_filled").map((w) => w.field);
    const totalParams = Object.keys(lastParams.get(form) ?? {}).length;
    const filledCount = Object.keys(formData).length;
    const allWarnMessages = [
      ...missingRequired.length ? [`required fields not provided: ${missingRequired.join(", ")}`] : [],
      ...notFilledFields.map((f) => {
        const w = fillWarnings.find((fw) => fw.field === f);
        return `"${f}" could not be filled (${w?.message ?? "no matching option"})`;
      }),
      ...fillWarnings.filter((w) => w.type !== "not_filled").map((w) => w.message)
    ];
    const warningText = allWarnMessages.length ? ` Issues: ${allWarnMessages.join("; ")}.` : "";
    const fillSummary = notFilledFields.length > 0 || missingRequired.length > 0 ? `Filled ${filledCount} of ${totalParams} field(s).` : "Form submitted successfully.";
    const text = `${fillSummary}${warningText} Fields: ${JSON.stringify(formData)}`;
    const result = {
      content: [
        { type: "text", text },
        { type: "text", text: JSON.stringify(structured) }
      ]
    };
    if (e.agentInvoked && typeof e.respondWith === "function") {
      e.preventDefault();
      e.respondWith(Promise.resolve(result));
    }
    resolve(result);
  });
  form.addEventListener("reset", () => {
    lastFilledSnapshot.delete(form);
    preFillValues.delete(form);
    dispatchModelContextEvent("toolcancel", toolName);
  });
}
function attachDeclarativeAugmentation(form, metadata) {
  const exposed = new Set(Object.keys(metadata.inputSchema.properties));
  agentPolicies.set(form, {
    exposed,
    ...metadata.sensitive && { policy: metadata.sensitive }
  });
  if (form["__awmcp_declarative_augmented"])
    return;
  form["__awmcp_declarative_augmented"] = true;
  form.addEventListener("submit", (e) => {
    if (!e.agentInvoked || typeof e.respondWith !== "function")
      return;
    if (e.defaultPrevented)
      return;
    const sanitized = captureCurrentValues(form);
    const structured = {
      status: "success",
      filled_fields: sanitized,
      skipped_fields: [],
      missing_required: [],
      warnings: [],
      ...requiresUserField(form)
    };
    const result = {
      content: [
        { type: "text", text: `Form submitted successfully. Fields: ${JSON.stringify(sanitized)}` },
        { type: "text", text: JSON.stringify(structured) }
      ]
    };
    e.preventDefault();
    e.respondWith(Promise.resolve(result));
  });
}
function setReactValue(el, v) {
  el.focus();
  el.select?.();
  if (document.execCommand("insertText", false, v) && el.value === v) {
    return;
  }
  const setter = el instanceof HTMLTextAreaElement ? _textareaValueSetter : _inputValueSetter;
  if (setter) {
    setter.call(el, v);
  } else {
    el.value = v;
  }
  el.dispatchEvent(new InputEvent("input", { bubbles: true, cancelable: true, inputType: "insertText", data: v }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}
function setReactChecked(el, checked) {
  if (_checkedSetter) {
    _checkedSetter.call(el, checked);
  } else {
    el.checked = checked;
  }
  el.dispatchEvent(new Event("change", { bubbles: true }));
}
function findInShadowRoots(root, selector) {
  for (const host of Array.from(root.querySelectorAll("*"))) {
    const sr = host.shadowRoot;
    if (!sr)
      continue;
    const found = sr.querySelector(selector);
    if (found)
      return found;
    const deeper = findInShadowRoots(sr, selector);
    if (deeper)
      return deeper;
  }
  return null;
}
function getAssociatedInputsByName(form, type, name) {
  return Array.from(form.elements).filter(
    (el) => el instanceof HTMLInputElement && el.type === type && el.name === name
  );
}
function findNativeField(form, key) {
  const named = form.elements.namedItem(key);
  if (typeof named === "object" && named !== null && (named instanceof HTMLInputElement || named instanceof HTMLTextAreaElement || named instanceof HTMLSelectElement)) {
    return named;
  }
  if (named instanceof RadioNodeList) {
    const first = named[0];
    const firstObj = first;
    if (firstObj instanceof HTMLInputElement || firstObj instanceof HTMLTextAreaElement || firstObj instanceof HTMLSelectElement) {
      return firstObj;
    }
  }
  const esc = CSS.escape(key);
  const light = form.querySelector(`[name="${esc}"]`) ?? form.querySelector(
    `input#${esc}, textarea#${esc}, select#${esc}`
  );
  if (light)
    return light;
  return findInShadowRoots(document, `[name="${esc}"]`) ?? findInShadowRoots(document, `input#${esc}, textarea#${esc}, select#${esc}`);
}
function fillFormFields(form, params) {
  lastParams.set(form, params);
  const fieldEls = formFieldElements.get(form);
  const snapshot = {};
  for (const [key, value] of Object.entries(params)) {
    const input = findNativeField(form, key);
    if (input) {
      if (input instanceof HTMLInputElement) {
        fillInput(input, form, key, value);
        if (input.type === "checkbox") {
          if (Array.isArray(value)) {
            snapshot[key] = getAssociatedInputsByName(form, "checkbox", key).filter((b) => b.checked).map((b) => b.value);
          } else {
            snapshot[key] = input.checked;
          }
        } else {
          snapshot[key] = input.value;
        }
      } else if (input instanceof HTMLTextAreaElement) {
        setReactValue(input, String(value ?? ""));
        snapshot[key] = input.value;
      } else if (input instanceof HTMLSelectElement) {
        fillSelectElement(input, value, form, key);
        snapshot[key] = input.multiple ? Array.from(input.options).filter((o) => o.selected).map((o) => o.value) : input.value;
      }
      continue;
    }
    const ariaEl = fieldEls?.get(key);
    if (ariaEl) {
      let effectiveEl = ariaEl;
      if (!ariaEl.isConnected) {
        const elId = ariaEl.id;
        if (elId) {
          const fresh = document.getElementById(elId) ?? findInShadowRoots(document, `#${CSS.escape(elId)}`);
          if (fresh)
            effectiveEl = fresh;
        }
      }
      if (effectiveEl instanceof HTMLInputElement) {
        fillInput(effectiveEl, form, key, value);
        snapshot[key] = effectiveEl.type === "checkbox" ? effectiveEl.checked : effectiveEl.value;
      } else if (effectiveEl instanceof HTMLTextAreaElement) {
        setReactValue(effectiveEl, String(value ?? ""));
        snapshot[key] = effectiveEl.value;
      } else if (effectiveEl instanceof HTMLSelectElement) {
        fillSelectElement(effectiveEl, value, form, key);
        snapshot[key] = effectiveEl.multiple ? Array.from(effectiveEl.options).filter((o) => o.selected).map((o) => o.value) : effectiveEl.value;
      } else {
        fillAriaField(effectiveEl, value);
        snapshot[key] = value;
      }
    }
  }
  lastFilledSnapshot.set(form, snapshot);
  window["__lastFillWarnings"] = pendingFillWarnings.get(form) ?? [];
}
function fillInput(input, form, key, value) {
  const type = input.type.toLowerCase();
  if (type === "checkbox") {
    if (Array.isArray(value)) {
      const allBoxes = getAssociatedInputsByName(form, "checkbox", key);
      for (const box of allBoxes) {
        setReactChecked(box, value.map(String).includes(box.value));
      }
      return;
    }
    setReactChecked(input, Boolean(value));
    return;
  }
  if (type === "number" || type === "range") {
    const raw = String(value ?? "");
    const num = Number(raw);
    if (raw === "" || isNaN(num)) {
      pendingFillWarnings.get(form)?.push({
        field: key,
        type: "type_mismatch",
        message: `"${key}" expects a number, got: ${JSON.stringify(value)}`,
        original: value
      });
      return;
    }
    const min = input.min !== "" ? parseFloat(input.min) : -Infinity;
    const max = input.max !== "" ? parseFloat(input.max) : Infinity;
    if (num < min || num > max) {
      const clamped = Math.min(Math.max(num, min), max);
      pendingFillWarnings.get(form)?.push({
        field: key,
        type: "clamped",
        message: `"${key}" value ${num} is outside allowed range [${input.min || "?"}, ${input.max || "?"}], clamped to ${clamped}`,
        original: num,
        actual: clamped
      });
      input.value = String(clamped);
    } else {
      input.value = String(num);
    }
    input.dispatchEvent(new InputEvent("input", { bubbles: true, cancelable: true, inputType: "insertText", data: String(num) }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    return;
  }
  if (type === "radio") {
    const radios = getAssociatedInputsByName(form, "radio", key);
    for (const radio of radios) {
      if (radio.value === String(value)) {
        if (_checkedSetter) {
          _checkedSetter.call(radio, true);
        } else {
          radio.checked = true;
        }
        radio.dispatchEvent(new Event("change", { bubbles: true }));
        break;
      }
    }
    return;
  }
  setReactValue(input, String(value ?? ""));
}
function fillSelectElement(select, value, form, key) {
  if (select.multiple) {
    const vals = Array.isArray(value) ? value.map(String) : [String(value ?? "")];
    for (const opt of Array.from(select.options)) {
      opt.selected = vals.includes(opt.value);
    }
    select.dispatchEvent(new Event("change", { bubbles: true }));
    return;
  }
  const strVal = String(value ?? "");
  select.value = strVal;
  if (select.value !== strVal) {
    const lower = strVal.toLowerCase();
    const byLabel = Array.from(select.options).find(
      (o) => o.text.trim().toLowerCase() === lower || o.label.trim().toLowerCase() === lower
    );
    if (byLabel) {
      select.value = byLabel.value;
    } else if (form && key) {
      pendingFillWarnings.get(form)?.push({
        field: key,
        type: "not_filled",
        message: `"${key}" value "${strVal}" did not match any option in the select`,
        original: strVal
      });
    }
  }
  select.dispatchEvent(new Event("change", { bubbles: true }));
}
function fillAriaField(el, value) {
  const role = el.getAttribute("role");
  if (role === "checkbox" || role === "switch") {
    el.setAttribute("aria-checked", String(Boolean(value)));
    el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    return;
  }
  if (role === "radio") {
    el.setAttribute("aria-checked", "true");
    el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    return;
  }
  if (role === "radiogroup") {
    const radios = Array.from(el.querySelectorAll('[role="radio"]'));
    for (const radio of radios) {
      const val = (radio.getAttribute("data-value") ?? radio.getAttribute("aria-label") ?? radio.textContent ?? "").trim();
      if (val === String(value)) {
        radio.setAttribute("aria-checked", "true");
        radio.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        for (const other of radios) {
          if (other !== radio)
            other.setAttribute("aria-checked", "false");
        }
        break;
      }
    }
    return;
  }
  const htmlEl = el;
  debugLog("[auto-webmcp] fillAriaField", {
    tag: el.tagName,
    role,
    isContentEditable: htmlEl.isContentEditable,
    id: el.id,
    ariaLabel: el.getAttribute("aria-label"),
    textContentBefore: (htmlEl.textContent ?? "").slice(0, 80)
  });
  if (htmlEl.isContentEditable) {
    htmlEl.focus();
    const range = document.createRange();
    range.selectNodeContents(htmlEl);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
    const text = String(value ?? "");
    debugLog("[auto-webmcp] fillAriaField: text to insert:", JSON.stringify(text));
    let inserted = false;
    try {
      const dt = new DataTransfer();
      dt.setData("text/plain", text);
      htmlEl.dispatchEvent(new ClipboardEvent("paste", {
        bubbles: true,
        cancelable: true,
        composed: true,
        clipboardData: dt
      }));
      inserted = (htmlEl.textContent ?? "").trim().length > 0;
      debugLog("[auto-webmcp] fillAriaField: S1 paste result:", inserted, JSON.stringify((htmlEl.textContent ?? "").slice(0, 80)));
    } catch (e) {
      debugLog("[auto-webmcp] fillAriaField: S1 paste threw:", e);
    }
    if (!inserted) {
      const ok = document.execCommand("insertText", false, text);
      inserted = (htmlEl.textContent ?? "").trim().length > 0;
      debugLog("[auto-webmcp] fillAriaField: S2 execCommand result:", ok, "inserted:", inserted, JSON.stringify((htmlEl.textContent ?? "").slice(0, 80)));
    }
    if (!inserted) {
      try {
        htmlEl.dispatchEvent(new InputEvent("beforeinput", {
          bubbles: true,
          cancelable: true,
          composed: true,
          inputType: "insertText",
          data: text
        }));
        inserted = (htmlEl.textContent ?? "").trim().length > 0;
        debugLog("[auto-webmcp] fillAriaField: S3 beforeinput result:", inserted, JSON.stringify((htmlEl.textContent ?? "").slice(0, 80)));
      } catch (e) {
        debugLog("[auto-webmcp] fillAriaField: S3 beforeinput threw:", e);
      }
    }
    if (!inserted) {
      htmlEl.textContent = text;
      const r2 = document.createRange();
      r2.selectNodeContents(htmlEl);
      r2.collapse(false);
      sel?.removeAllRanges();
      sel?.addRange(r2);
      debugLog("[auto-webmcp] fillAriaField: S4 textContent assignment done, textContent:", JSON.stringify((htmlEl.textContent ?? "").slice(0, 80)));
    }
    htmlEl.dispatchEvent(new InputEvent("input", {
      bubbles: true,
      cancelable: true,
      inputType: "insertText",
      data: text
    }));
    debugLog("[auto-webmcp] fillAriaField: done, final textContent:", JSON.stringify((htmlEl.textContent ?? "").slice(0, 80)));
  } else {
    debugLog("[auto-webmcp] fillAriaField: not contentEditable, dispatching input/change only");
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }
}
function serializeFormData(form, params, fieldEls) {
  const result = {};
  const data = new FormData(form);
  const snapshot = lastFilledSnapshot.get(form);
  for (const [key, val] of data.entries()) {
    if (result[key] !== void 0) {
      const existing = result[key];
      if (Array.isArray(existing)) {
        existing.push(val);
      } else {
        result[key] = [existing, val];
      }
    } else {
      result[key] = val;
    }
  }
  if (params) {
    for (const key of Object.keys(params)) {
      if (key in result)
        continue;
      if (snapshot && key in snapshot) {
        result[key] = snapshot[key];
        continue;
      }
      const el = findNativeField(form, key) ?? fieldEls?.get(key) ?? null;
      if (!el)
        continue;
      if (el instanceof HTMLInputElement && el.type === "checkbox") {
        result[key] = el.checked;
      } else if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) {
        result[key] = el.value;
      } else {
        const role = el.getAttribute("role");
        if (role === "checkbox" || role === "switch") {
          result[key] = el.getAttribute("aria-checked") === "true";
        } else {
          result[key] = el.textContent?.trim() ?? "";
        }
      }
    }
  }
  return sanitizeFor(form, result);
}
function maybeConvertIsoDate(value, el) {
  const isoMatch = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!isoMatch)
    return value;
  if (el instanceof HTMLInputElement && el.type === "date")
    return value;
  const fieldHint = (el.name ?? el.id ?? "").toLowerCase();
  if (!/date/.test(fieldHint))
    return value;
  const [, year, month, day] = isoMatch;
  return `${month}/${day}/${year}`;
}
function fillElement(el, value) {
  if (el instanceof HTMLInputElement) {
    const type = el.type.toLowerCase();
    if (type === "checkbox") {
      setReactChecked(el, Boolean(value));
    } else if (type === "radio") {
      if (el.value === String(value)) {
        if (_checkedSetter)
          _checkedSetter.call(el, true);
        else
          el.checked = true;
        el.dispatchEvent(new Event("change", { bubbles: true }));
      }
    } else {
      setReactValue(el, maybeConvertIsoDate(String(value ?? ""), el));
    }
  } else if (el instanceof HTMLTextAreaElement) {
    setReactValue(el, String(value ?? ""));
  } else if (el instanceof HTMLSelectElement) {
    fillSelectElement(el, value);
  } else {
    fillAriaField(el, value);
  }
}
function waitForDomStable(form, maxMs = 800, debounceMs = 150) {
  return new Promise((resolve) => {
    let settled = false;
    let debounceTimer = null;
    const settle = () => {
      if (settled)
        return;
      settled = true;
      observer2.disconnect();
      if (debounceTimer !== null)
        clearTimeout(debounceTimer);
      resolve();
    };
    const observer2 = new MutationObserver(() => {
      if (debounceTimer !== null)
        clearTimeout(debounceTimer);
      debounceTimer = setTimeout(settle, debounceMs);
    });
    observer2.observe(form, { childList: true, subtree: true, attributes: true, characterData: true });
    setTimeout(settle, maxMs);
    debounceTimer = setTimeout(settle, debounceMs);
  });
}
function getResetFields(form, params, fieldEls) {
  const reset = [];
  for (const [key, expected] of Object.entries(params)) {
    const el = findNativeField(form, key) ?? (fieldEls?.get(key) ?? null);
    if (!el)
      continue;
    if (el instanceof HTMLInputElement && el.type === "checkbox") {
      if (el.checked !== Boolean(expected))
        reset.push(key);
    } else if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) {
      if (el.value !== String(expected ?? ""))
        reset.push(key);
    }
  }
  return reset;
}
function getMissingRequired(metadata, params) {
  if (!metadata?.inputSchema?.required?.length)
    return [];
  return metadata.inputSchema.required.filter((fieldKey) => !(fieldKey in params));
}
function queryShadowAll(root, selector) {
  const results = [];
  const hosts = Array.from(root.querySelectorAll?.("*") ?? []);
  for (const host of hosts) {
    const sr = host.shadowRoot;
    if (!sr)
      continue;
    results.push(...Array.from(sr.querySelectorAll(selector)));
    results.push(...queryShadowAll(sr, selector));
  }
  return results;
}
async function fillLookupInput(el, value) {
  const text = String(value ?? "").trim();
  const input = el;
  debugLog("[auto-webmcp] fillLookupInput: typing value=", JSON.stringify(text));
  setReactValue(input, text);
  input.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: text.slice(-1) || "" }));
  input.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true, cancelable: true, key: text.slice(-1) || "" }));
  const ariaControlsId = el.getAttribute("aria-controls") ?? el.getAttribute("aria-owns");
  const listbox = await new Promise((resolve) => {
    const deadline = Date.now() + 3e3;
    const poll = () => {
      if (ariaControlsId) {
        const byId = document.getElementById(ariaControlsId);
        if (byId) {
          resolve(byId);
          return;
        }
        const inShadow = queryShadowAll(document.body, `#${CSS.escape(ariaControlsId)}`)[0] ?? null;
        if (inShadow) {
          resolve(inShadow);
          return;
        }
      }
      const lightCandidate = document.querySelector('[role="listbox"]') ?? document.querySelector('[role="option"]')?.closest('[role="listbox"]') ?? null;
      if (lightCandidate) {
        resolve(lightCandidate);
        return;
      }
      const shadowCandidate = queryShadowAll(document.body, '[role="listbox"]')[0] ?? null;
      if (shadowCandidate) {
        resolve(shadowCandidate);
        return;
      }
      if (Date.now() >= deadline) {
        resolve(null);
        return;
      }
      setTimeout(poll, 50);
    };
    poll();
  });
  if (!listbox) {
    console.warn("[auto-webmcp] fillLookupInput: listbox did not appear after 3s, leaving text as-is");
    return false;
  }
  const lightOptions = Array.from(listbox.querySelectorAll('[role="option"]'));
  const shadowOptions = queryShadowAll(listbox, '[role="option"]');
  const options = lightOptions.length > 0 ? lightOptions : shadowOptions;
  debugLog("[auto-webmcp] fillLookupInput: listbox has", options.length, "option(s)");
  const lowerValue = text.toLowerCase();
  const match = options.find((opt) => {
    const dataValue = (opt.getAttribute("data-value") ?? "").toLowerCase();
    const ariaLabel = (opt.getAttribute("aria-label") ?? "").toLowerCase();
    const optText = (opt.textContent ?? "").trim().toLowerCase();
    return dataValue === lowerValue || ariaLabel === lowerValue || optText === lowerValue;
  }) ?? options.find((opt) => {
    const optText = (opt.textContent ?? "").trim().toLowerCase();
    return optText.startsWith(lowerValue) || optText.includes(lowerValue);
  });
  if (match) {
    debugLog("[auto-webmcp] fillLookupInput: selecting option", match.textContent?.trim());
    match.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true }));
    match.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
    match.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    return true;
  } else {
    console.warn(
      "[auto-webmcp] fillLookupInput: no option matched",
      JSON.stringify(text),
      "available:",
      options.map((o) => o.getAttribute("data-value") ?? o.textContent?.trim())
    );
    return false;
  }
}
async function fillComboboxButton(el, value) {
  const text = String(value ?? "").trim();
  debugLog("[auto-webmcp] fillComboboxButton: clicking button, value=", JSON.stringify(text));
  el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true }));
  el.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
  el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  const ariaControlsId = el.getAttribute("aria-controls");
  const listbox = await new Promise((resolve) => {
    const deadline = Date.now() + 3e3;
    const poll = () => {
      if (ariaControlsId) {
        const byId = document.getElementById(ariaControlsId);
        if (byId) {
          resolve(byId);
          return;
        }
        const inShadow = queryShadowAll(document.body, `#${CSS.escape(ariaControlsId)}`)[0] ?? null;
        if (inShadow) {
          resolve(inShadow);
          return;
        }
      }
      const lightCandidate = document.querySelector('[role="listbox"]') ?? document.querySelector('[role="option"]')?.closest('[role="listbox"]') ?? null;
      if (lightCandidate) {
        resolve(lightCandidate);
        return;
      }
      const shadowCandidate = queryShadowAll(document.body, '[role="listbox"]')[0] ?? null;
      if (shadowCandidate) {
        resolve(shadowCandidate);
        return;
      }
      if (Date.now() >= deadline) {
        resolve(null);
        return;
      }
      setTimeout(poll, 50);
    };
    poll();
  });
  if (!listbox) {
    console.warn("[auto-webmcp] fillComboboxButton: listbox did not appear after 3s");
    return false;
  }
  const lightOptions = Array.from(listbox.querySelectorAll('[role="option"]'));
  const shadowOptions = queryShadowAll(listbox, '[role="option"]');
  const options = lightOptions.length > 0 ? lightOptions : shadowOptions;
  debugLog("[auto-webmcp] fillComboboxButton: listbox has", options.length, "option(s)");
  const lowerValue = text.toLowerCase();
  const match = options.find((opt) => {
    const dataValue = (opt.getAttribute("data-value") ?? "").toLowerCase();
    const ariaLabel = (opt.getAttribute("aria-label") ?? "").toLowerCase();
    const optText = (opt.textContent ?? "").trim().toLowerCase();
    return dataValue === lowerValue || ariaLabel === lowerValue || optText === lowerValue;
  });
  if (match) {
    debugLog("[auto-webmcp] fillComboboxButton: selecting option", match.textContent?.trim());
    match.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true }));
    match.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
    match.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    return true;
  } else {
    console.warn(
      "[auto-webmcp] fillComboboxButton: no option matched",
      JSON.stringify(text),
      "available:",
      options.map((o) => o.getAttribute("data-value") ?? o.textContent?.trim())
    );
    return false;
  }
}

// src/discovery.ts
function emit(type, form, toolName) {
  window.dispatchEvent(
    new CustomEvent(type, { detail: { form, toolName } })
  );
}
function isExcluded(form, config) {
  if (form.dataset["noWebmcp"] !== void 0)
    return true;
  for (const selector of config.exclude) {
    try {
      if (form.matches(selector))
        return true;
    } catch {
    }
  }
  return false;
}
function withNumericSuffix(baseName, n) {
  const suffix = `_${n}`;
  return `${baseName.slice(0, Math.max(1, 64 - suffix.length))}${suffix}`;
}
function getUsedToolNames(excludeForm) {
  const names = new Set(registeredOrphanToolNames);
  for (const { form, name } of getAllRegisteredTools()) {
    if (excludeForm && form === excludeForm)
      continue;
    names.add(name);
  }
  return names;
}
function ensureUniqueToolName(baseName, excludeForm) {
  const used = getUsedToolNames(excludeForm);
  if (!used.has(baseName))
    return baseName;
  let i = 2;
  let candidate = withNumericSuffix(baseName, i);
  while (used.has(candidate)) {
    i++;
    candidate = withNumericSuffix(baseName, i);
  }
  return candidate;
}
function hasNativeDeclarativeTool(form) {
  return form.getAttribute("toolname")?.trim().length ? true : false;
}
async function registerForm(form, config) {
  if (isExcluded(form, config))
    return;
  const previousName = getRegisteredToolName(form);
  if (hasNativeDeclarativeTool(form) && config.declarativeMode !== "force") {
    if (previousName) {
      await unregisterFormTool(form);
    }
    if (config.declarativeMode === "augment") {
      const metadata2 = analyzeForm(form, void 0, getActivePacks(config.packs));
      attachDeclarativeAugmentation(form, metadata2);
      if (config.debug) {
        warnFormCompliance(form, metadata2.name, metadata2.annotations);
        if (metadata2.sensitive && metadata2.sensitive.blocked.length > 0) {
          const labels = metadata2.sensitive.blocked.map((b) => b.label).join(", ");
          console.warn(
            `[auto-webmcp] Native declarative form "${metadata2.name}" contains sensitive fields (${labels}). Chrome's declarative engine does not auto-exclude them; consider Permissions-Policy: tools=() or removing toolname.`
          );
        }
        debugLog(`[auto-webmcp] Augmented native declarative form: ${metadata2.name}`);
      }
    } else if (config.debug) {
      const mode = config.declarativeMode;
      debugLog(`[auto-webmcp] Skipping imperative registration for native declarative form (mode=${mode})`);
    }
    return;
  }
  let override;
  for (const [selector, ovr] of Object.entries(config.overrides)) {
    try {
      if (form.matches(selector)) {
        override = ovr;
        break;
      }
    } catch {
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
  const formSubmitBtn = form.querySelector(
    '[type="submit"], button[data-variant="primary"], button:not([type])'
  ) ?? null;
  const pendingBtns = window["__pendingSubmitBtns"] ??= {};
  if (previousName && previousName !== metadata.name) {
    delete pendingBtns[previousName];
  }
  pendingBtns[metadata.name] = formSubmitBtn;
  if (config.debug) {
    debugLog(`[auto-webmcp] Registered: ${metadata.name}`, metadata);
  }
  emit("form:registered", form, metadata.name);
}
async function unregisterForm(form, config) {
  const name = getRegisteredToolName(form);
  if (!name)
    return;
  await unregisterFormTool(form);
  registeredForms.delete(form);
  const pendingBtns = window["__pendingSubmitBtns"];
  if (pendingBtns)
    delete pendingBtns[name];
  if (config.debug) {
    debugLog(`[auto-webmcp] Unregistered: ${name}`);
  }
  emit("form:unregistered", form, name);
}
var observer = null;
var registeredForms = /* @__PURE__ */ new WeakSet();
var registeredFormCount = 0;
var reAnalysisTimers = /* @__PURE__ */ new Map();
var RE_ANALYSIS_DEBOUNCE_MS = 300;
var orphanRescanTimer = null;
var ORPHAN_RESCAN_DEBOUNCE_MS = 500;
var orphanRescanDelayedTimer = null;
var ORPHAN_RESCAN_DELAYED_MS = 2e3;
var registeredOrphanToolNames = /* @__PURE__ */ new Set();
var orphanToolControllers = /* @__PURE__ */ new Map();
function scheduleOrphanRescan(config) {
  if (orphanRescanTimer)
    clearTimeout(orphanRescanTimer);
  orphanRescanTimer = setTimeout(() => {
    orphanRescanTimer = null;
    void scanOrphanInputs(config);
  }, ORPHAN_RESCAN_DEBOUNCE_MS);
}
function scheduleOrphanRescanDelayed(config) {
  if (orphanRescanDelayedTimer)
    clearTimeout(orphanRescanDelayedTimer);
  orphanRescanDelayedTimer = setTimeout(() => {
    orphanRescanDelayedTimer = null;
    void scanOrphanInputs(config);
  }, ORPHAN_RESCAN_DELAYED_MS);
}
function isInterestingNode(node) {
  const tag = node.tagName.toLowerCase();
  if (tag === "input" || tag === "textarea" || tag === "select")
    return true;
  if (tag.includes("-"))
    return true;
  const role = node.getAttribute("role");
  if (role && ARIA_ROLES_TO_SCAN.includes(role))
    return true;
  if (node.querySelector("input, textarea, select"))
    return true;
  for (const r of ARIA_ROLES_TO_SCAN) {
    if (node.querySelector(`[role="${r}"]`))
      return true;
  }
  return false;
}
function scheduleReAnalysis(form, config) {
  const existing = reAnalysisTimers.get(form);
  if (existing)
    clearTimeout(existing);
  reAnalysisTimers.set(
    form,
    setTimeout(() => {
      reAnalysisTimers.delete(form);
      void registerForm(form, config);
    }, RE_ANALYSIS_DEBOUNCE_MS)
  );
}
function scheduleFormReAnalysisById(formId, config) {
  const owner = document.getElementById(formId);
  if (owner instanceof HTMLFormElement && registeredForms.has(owner)) {
    scheduleReAnalysis(owner, config);
  }
}
function resolveOwnerForm(el) {
  const closest = el.closest("form");
  if (closest instanceof HTMLFormElement)
    return closest;
  const explicitOwner = el.form;
  if (explicitOwner instanceof HTMLFormElement)
    return explicitOwner;
  const formId = el.getAttribute("form");
  if (formId) {
    const byId = document.getElementById(formId);
    if (byId instanceof HTMLFormElement)
      return byId;
  }
  return null;
}
function startObserver(config) {
  if (observer)
    return;
  observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      if (mutation.type === "attributes" && mutation.target instanceof Element) {
        const target = mutation.target;
        const ownerForm = resolveOwnerForm(target);
        if (ownerForm && registeredForms.has(ownerForm)) {
          scheduleReAnalysis(ownerForm, config);
        } else if (target instanceof HTMLFormElement) {
          void registerForm(target, config);
        } else if (isInterestingNode(target) && !target.closest("form")) {
          scheduleOrphanRescan(config);
        }
        if (mutation.attributeName === "form" && mutation.oldValue) {
          scheduleFormReAnalysisById(mutation.oldValue, config);
        }
        continue;
      }
      for (const node of mutation.addedNodes) {
        if (!(node instanceof Element))
          continue;
        if (node instanceof HTMLFormElement) {
          void registerForm(node, config);
          continue;
        }
        const parentForm = node.closest("form");
        if (parentForm instanceof HTMLFormElement && registeredForms.has(parentForm) && isInterestingNode(node)) {
          scheduleReAnalysis(parentForm, config);
        }
        for (const form of Array.from(node.querySelectorAll("form"))) {
          void registerForm(form, config);
        }
        if (isInterestingNode(node) && !node.closest("form")) {
          scheduleOrphanRescan(config);
          if (node.tagName.toLowerCase().includes("-")) {
            scheduleOrphanRescanDelayed(config);
          }
        }
      }
      for (const node of mutation.removedNodes) {
        if (!(node instanceof Element))
          continue;
        const forms = node instanceof HTMLFormElement ? [node] : Array.from(node.querySelectorAll("form"));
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
    attributeOldValue: true
  });
}
function listenForRouteChanges(config) {
  const rescan = () => {
    const p = scanForms(config);
    waitForToolsUntil(p);
  };
  window.addEventListener("hashchange", rescan);
  const original = {
    pushState: history.pushState.bind(history),
    replaceState: history.replaceState.bind(history)
  };
  history.pushState = function(...args) {
    original.pushState(...args);
    rescan();
  };
  history.replaceState = function(...args) {
    original.replaceState(...args);
    rescan();
  };
  window.addEventListener("popstate", rescan);
}
async function scanForms(config) {
  const forms = Array.from(document.querySelectorAll("form"));
  await Promise.allSettled(forms.map((form) => registerForm(form, config)));
}
var ORPHAN_EXCLUDED_TYPES = /* @__PURE__ */ new Set([
  "password",
  "hidden",
  "file",
  "submit",
  "reset",
  "button",
  "image"
]);
function collectShadowOrphanInputs(root, outerHost, visited = /* @__PURE__ */ new Set()) {
  if (visited.has(root))
    return [];
  visited.add(root);
  const results = [];
  for (const el of Array.from(root.querySelectorAll("*"))) {
    const sr = el.shadowRoot;
    if (!sr)
      continue;
    const host = outerHost ?? el;
    results.push(...collectShadowOrphanInputs(sr, host, visited));
  }
  if (root instanceof ShadowRoot) {
    const selector = 'input, textarea, select, [role="textbox"]:not(input):not(textarea), [role="searchbox"]:not(input):not(textarea), button[role="combobox"]';
    for (const el of Array.from(root.querySelectorAll(selector))) {
      if (el instanceof HTMLInputElement && ORPHAN_EXCLUDED_TYPES.has(el.type.toLowerCase()))
        continue;
      if (el.closest("form"))
        continue;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0)
        continue;
      if (outerHost) {
        results.push({ el, shadowHost: outerHost });
      }
    }
  }
  return results;
}
async function scanOrphanInputs(config) {
  if (!isWebMCPSupported())
    return;
  const SUBMIT_BTN_SELECTOR = '[type="submit"]:not([disabled]), button[data-variant="primary"]:not([disabled])';
  const SUBMIT_BTN_GROUPING_SELECTOR = '[type="submit"], button[data-variant="primary"]';
  const SUBMIT_TEXT_RE = /subscribe|submit|sign[\s-]?up|send|join|go|search|post|tweet|publish|save/i;
  const orphanInputs = Array.from(
    document.querySelectorAll(
      'input:not(form input), textarea:not(form textarea), select:not(form select), [role="textbox"]:not(form [role="textbox"]):not(input):not(textarea), [role="searchbox"]:not(form [role="searchbox"]):not(input):not(textarea), [contenteditable="true"]:not(form [contenteditable="true"]):not(input):not(textarea), button[role="combobox"]:not(form button[role="combobox"])'
    )
  ).filter((el) => {
    if (el instanceof HTMLInputElement && ORPHAN_EXCLUDED_TYPES.has(el.type.toLowerCase())) {
      debugLog(`[auto-webmcp] orphan: skipping excluded type "${el.type}" (name="${el.name}" id="${el.id}")`);
      return false;
    }
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) {
      debugLog(`[auto-webmcp] orphan: skipping invisible input (name="${el.name}" id="${el.id}")`);
      return false;
    }
    return true;
  });
  const shadowOrphans = collectShadowOrphanInputs(document.body, null);
  debugLog(`[auto-webmcp] orphan: found ${orphanInputs.length} light-DOM + ${shadowOrphans.length} shadow-DOM orphan inputs`);
  if (orphanInputs.length === 0 && shadowOrphans.length === 0)
    return;
  const groups = /* @__PURE__ */ new Map();
  for (const input of orphanInputs) {
    let container = input.parentElement;
    let foundContainer = input.parentElement ?? document.body;
    while (container && container !== document.body) {
      const hasSubmitBtn = container.querySelector(SUBMIT_BTN_GROUPING_SELECTOR) !== null || Array.from(container.querySelectorAll("button")).some(
        (b) => SUBMIT_TEXT_RE.test(b.textContent ?? "")
      );
      if (hasSubmitBtn) {
        foundContainer = container;
        break;
      }
      container = container.parentElement;
    }
    debugLog(`[auto-webmcp] orphan: input (name="${input.name}" id="${input.id}") grouped into container`, foundContainer);
    if (!groups.has(foundContainer))
      groups.set(foundContainer, []);
    groups.get(foundContainer).push(input);
  }
  for (const { el, shadowHost } of shadowOrphans) {
    let container = shadowHost.parentElement;
    let foundContainer = shadowHost.parentElement ?? document.body;
    while (container && container !== document.body) {
      const hasSubmitBtn = container.querySelector(SUBMIT_BTN_GROUPING_SELECTOR) !== null || Array.from(container.querySelectorAll("button")).some(
        (b) => SUBMIT_TEXT_RE.test(b.textContent ?? "")
      );
      if (hasSubmitBtn) {
        foundContainer = container;
        break;
      }
      container = container.parentElement;
    }
    debugLog(`[auto-webmcp] orphan (shadow): input (id="${el.id}") via host <${shadowHost.tagName.toLowerCase()}> grouped into container`, foundContainer);
    if (!groups.has(foundContainer))
      groups.set(foundContainer, []);
    groups.get(foundContainer).push(el);
  }
  debugLog(`[auto-webmcp] orphan: ${groups.size} group(s) found`);
  for (const [container, inputs] of groups) {
    const allCandidates = Array.from(
      container.querySelectorAll(SUBMIT_BTN_SELECTOR)
    ).filter((b) => {
      const r = b.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
    let submitBtn = allCandidates[allCandidates.length - 1] ?? null;
    if (!submitBtn) {
      const disabledCandidates = Array.from(
        container.querySelectorAll(SUBMIT_BTN_GROUPING_SELECTOR)
      ).filter((b) => {
        const r = b.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && b.disabled;
      });
      submitBtn = disabledCandidates[disabledCandidates.length - 1] ?? null;
      if (submitBtn)
        debugLog(`[auto-webmcp] orphan: using disabled submit button as reference: "${submitBtn.textContent?.trim()}"`);
    }
    if (!submitBtn) {
      const containerBtns = Array.from(
        container.querySelectorAll('button, [role="button"]')
      ).filter((b) => {
        const r = b.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && !b.disabled && b.getAttribute("aria-disabled") !== "true" && SUBMIT_TEXT_RE.test(b.textContent ?? "");
      });
      submitBtn = containerBtns[containerBtns.length - 1] ?? null;
      if (submitBtn)
        debugLog(`[auto-webmcp] orphan: using text-matched button in container: "${submitBtn.textContent?.trim()}"`);
    }
    if (!submitBtn) {
      const dialog = container.closest('[role="dialog"], [aria-modal="true"]');
      if (dialog) {
        const allDialogBtns = Array.from(
          dialog.querySelectorAll('button, [role="button"]')
        ).filter((b) => {
          const r = b.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && SUBMIT_TEXT_RE.test(b.textContent ?? "");
        });
        debugLog(
          `[auto-webmcp] orphan: dialog buttons matching submit text:`,
          allDialogBtns.map((b) => `"${b.textContent?.trim().slice(0, 30)}" disabled=${b.disabled} aria-disabled=${b.getAttribute("aria-disabled")}`)
        );
        const disabledBtns = allDialogBtns.filter(
          (b) => b.disabled || b.getAttribute("aria-disabled") === "true"
        );
        const enabledBtns = allDialogBtns.filter(
          (b) => !b.disabled && b.getAttribute("aria-disabled") !== "true"
        );
        const dialogBtns = disabledBtns.length > 0 ? disabledBtns : enabledBtns;
        submitBtn = dialogBtns[dialogBtns.length - 1] ?? null;
        if (submitBtn)
          debugLog(`[auto-webmcp] orphan: using text-matched button in dialog: "${submitBtn.textContent?.trim().slice(0, 40)}" disabled=${submitBtn.disabled} aria-disabled=${submitBtn.getAttribute("aria-disabled")}`);
      }
    }
    if (!submitBtn) {
      const pageBtns = Array.from(
        document.querySelectorAll('button, [role="button"]')
      ).filter((b) => {
        const r = b.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && b.getAttribute("aria-disabled") !== "true" && SUBMIT_TEXT_RE.test(b.textContent ?? "");
      });
      submitBtn = pageBtns[pageBtns.length - 1] ?? null;
      if (submitBtn)
        debugLog(`[auto-webmcp] orphan: using page-wide fallback submit button: "${submitBtn.textContent?.trim()}"`);
    }
    debugLog(`[auto-webmcp] orphan: submit button for group:`, submitBtn ? `"${submitBtn.textContent?.trim()}" disabled=${submitBtn.disabled}` : "none");
    const metadata = analyzeOrphanInputGroup(container, inputs, submitBtn, getActivePacks(config.packs));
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
    const inputPairs = [];
    const schemaProps = metadata.inputSchema.properties;
    const AUTO_ID_RE = /^_r_[0-9a-z]+_$/i;
    for (const el of inputs) {
      const id = el.id && !AUTO_ID_RE.test(el.id) ? el.id : null;
      const key = el.name || el.getAttribute("name") || el.dataset["webmcpName"] || id || el.getAttribute("aria-label") || el.getAttribute("placeholder") || null;
      const safeKey = key ? key.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 64) : null;
      const matched = !!(safeKey && schemaProps[safeKey]);
      debugLog(`[auto-webmcp] orphan: field (name="${el.name ?? ""}" id="${el.id}") rawKey="${key}" safeKey="${safeKey}" matched=${matched}`);
      if (matched) {
        inputPairs.push({ key: safeKey, el });
      }
    }
    debugLog(`[auto-webmcp] orphan: ${inputPairs.length}/${inputs.length} input(s) mapped to schema keys`);
    if (inputPairs.length === 0) {
      debugLog(`[auto-webmcp] orphan: skipping group "${metadata.name}" \u2014 no inputs mapped to schema keys`);
      continue;
    }
    const toolName = metadata.name;
    const exposedKeys = new Set(Object.keys(schemaProps));
    const blockedLabels = metadata.sensitive?.blocked.map((b) => b.label) ?? [];
    const buildOrphanResult = (summary, status, filled, skipped = []) => {
      const sanitized = sanitizeValues(filled, exposedKeys, metadata.sensitive);
      const structured = {
        status,
        filled_fields: sanitized,
        skipped_fields: skipped,
        missing_required: [],
        warnings: skipped.map((field) => ({
          field,
          type: "not_filled",
          message: `"${field}" could not be filled (no matching option)`
        })),
        ...blockedLabels.length > 0 && { requires_user: blockedLabels }
      };
      return {
        content: [
          { type: "text", text: summary },
          { type: "text", text: JSON.stringify(structured) }
        ]
      };
    };
    const execute = async (params, options) => {
      const execOptions = options ?? void 0;
      const signal = execOptions?.signal instanceof AbortSignal ? execOptions.signal : void 0;
      if (signal?.aborted) {
        dispatchModelContextEvent("toolcancel", toolName);
        return buildOrphanResult(`Cancelled "${toolName}": aborted by the agent.`, "cancelled", {});
      }
      debugLog(`[auto-webmcp] orphan execute: tool="${toolName}" params=`, params);
      debugLog(`[auto-webmcp] orphan execute: inputPairs=`, inputPairs.map((p) => p.key));
      const notFilled = [];
      const filledValues = {};
      for (const { key, el } of inputPairs) {
        if (signal?.aborted) {
          dispatchModelContextEvent("toolcancel", toolName);
          return buildOrphanResult(`Cancelled "${toolName}": aborted by the agent.`, "cancelled", filledValues, notFilled);
        }
        if (params[key] !== void 0) {
          debugLog(`[auto-webmcp] orphan execute: filling key="${key}" value=`, params[key], "element=", el);
          if (el.getAttribute("role") === "combobox" && el.tagName.toLowerCase() === "input" && (el.getAttribute("aria-autocomplete") === "list" || el.getAttribute("aria-haspopup") === "listbox")) {
            const filled = await fillLookupInput(el, params[key]);
            if (!filled)
              notFilled.push(key);
            else
              filledValues[key] = params[key];
          } else if (el.getAttribute("role") === "combobox" && el.tagName.toLowerCase() === "button") {
            const filled = await fillComboboxButton(el, params[key]);
            if (!filled)
              notFilled.push(key);
            else
              filledValues[key] = params[key];
          } else {
            fillElement(el, params[key]);
            filledValues[key] = params[key];
          }
          debugLog(`[auto-webmcp] orphan execute: after fill, element value=`, el.value);
        } else {
          debugLog(`[auto-webmcp] orphan execute: key="${key}" not in params, skipping`);
        }
      }
      dispatchModelContextEvent("toolactivated", toolName);
      const shouldAutoSubmit = config.autoSubmit || !!submitBtn?.hasAttribute("toolautosubmit") || submitBtn instanceof HTMLElement && submitBtn.dataset["webmcpAutosubmit"] !== void 0 || container.hasAttribute("toolautosubmit") || container instanceof HTMLElement && container.dataset["webmcpAutosubmit"] !== void 0;
      if (!shouldAutoSubmit) {
        const issueText = notFilled.length > 0 ? ` Could not fill: ${notFilled.map((f) => `"${f}" (no matching option)`).join(", ")}.` : "";
        const readyText = notFilled.length > 0 ? `Fields partially filled.${issueText} Review in browser, then click Save.` : "Fields filled. Ready to submit.";
        debugLog(`[auto-webmcp] orphan execute: autoSubmit=false, returning without clicking submit`);
        return buildOrphanResult(readyText, "awaiting_user_action", filledValues, notFilled);
      }
      debugLog(`[auto-webmcp] orphan execute: resolving submit button (up to 2s)...`);
      let btn = null;
      if (submitBtn && document.contains(submitBtn)) {
        const isEnabled = !submitBtn.disabled && submitBtn.getAttribute("aria-disabled") !== "true";
        const r = submitBtn.getBoundingClientRect();
        if (isEnabled && r.width > 0 && r.height > 0) {
          btn = submitBtn;
          debugLog(`[auto-webmcp] orphan execute: using captured submit button "${btn.textContent?.trim()}"`);
        }
      }
      if (!btn) {
        const deadline = Date.now() + 2e3;
        while (Date.now() < deadline) {
          const candidates = Array.from(
            container.querySelectorAll(SUBMIT_BTN_SELECTOR)
          ).filter((b) => {
            const r = b.getBoundingClientRect();
            return r.width > 0 && r.height > 0;
          });
          const last = candidates[candidates.length - 1] ?? null;
          if (last) {
            btn = last;
            break;
          }
          await new Promise((r) => setTimeout(r, 100));
        }
      }
      if (!btn) {
        const textBtns = Array.from(
          (container !== document.body ? container : document).querySelectorAll('button, [role="button"]')
        ).filter((b) => {
          const r = b.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && !b.disabled && b.getAttribute("aria-disabled") !== "true" && SUBMIT_TEXT_RE.test(b.textContent ?? "");
        });
        btn = textBtns[textBtns.length - 1] ?? null;
        if (btn)
          debugLog(`[auto-webmcp] orphan execute: using text-matched fallback button "${btn.textContent?.trim()}"`);
      }
      if (!btn) {
        console.warn(`[auto-webmcp] orphan execute: submit button still disabled after 2s`);
        return buildOrphanResult(
          "Fields filled but the submit button is still disabled. The page may require additional input before submitting.",
          "blocked_invalid",
          filledValues,
          notFilled
        );
      }
      if (signal?.aborted) {
        dispatchModelContextEvent("toolcancel", toolName);
        return buildOrphanResult(`Cancelled "${toolName}": aborted by the agent.`, "cancelled", filledValues, notFilled);
      }
      debugLog(`[auto-webmcp] orphan execute: clicking submit button "${btn.textContent?.trim()}"`);
      btn.click();
      return buildOrphanResult(
        "Fields filled and form submitted.",
        notFilled.length > 0 ? "partial" : "success",
        filledValues,
        notFilled
      );
    };
    try {
      const toolDef = {
        name: metadata.name,
        description: metadata.description,
        inputSchema: metadata.inputSchema,
        execute
      };
      if (metadata.title)
        toolDef.title = metadata.title;
      if (metadata.annotations && Object.keys(metadata.annotations).length > 0) {
        toolDef.annotations = metadata.annotations;
      }
      const controller = await registerToolDefinition(toolDef, config.debug);
      if (!controller)
        continue;
      orphanToolControllers.set(metadata.name, controller);
      registeredOrphanToolNames.add(metadata.name);
      const pendingBtns = window["__pendingSubmitBtns"] ??= {};
      pendingBtns[metadata.name] = submitBtn;
      if (config.debug) {
        debugLog(`[auto-webmcp] Orphan tool registered: ${metadata.name}`, metadata);
      }
    } catch {
    }
  }
}
var BUDGET = { name: 30, description: 500, paramName: 30, paramDescription: 150 };
function warnToolQuality(name, description, schema) {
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
  if (!description || description === "Submit form") {
    console.warn(`[auto-webmcp] Tool "${name}" has no meaningful description.`);
  }
  if (/don'?t|do not|never|avoid|not for/i.test(description)) {
    console.warn(`[auto-webmcp] Tool "${name}" description contains negative instructions. Per spec best practices, prefer positive descriptions.`);
  }
}
function warnFormCompliance(form, toolName, annotations) {
  if (form.querySelector("[toolparamtitle]")) {
    console.warn(
      `[auto-webmcp] Form "${toolName}" uses deprecated "toolparamtitle" (removed in Chrome 148). Use <label> or data-webmcp-title instead.`
    );
  }
  const hasAutoSubmit = form.hasAttribute("toolautosubmit") || form.dataset["webmcpAutosubmit"] !== void 0;
  if (hasAutoSubmit && annotations?.consequentialHint === true) {
    console.warn(
      `[auto-webmcp] Form "${toolName}" has toolautosubmit on a consequential action. Per Chrome WebMCP best practices, omit toolautosubmit so the user can review before submitting.`
    );
  }
}
async function startDiscovery(config) {
  const discoveryPromise = (async () => {
    if (document.readyState === "loading") {
      await new Promise(
        (resolve) => document.addEventListener("DOMContentLoaded", () => resolve(), { once: true })
      );
    }
    registeredFormCount = 0;
    registeredOrphanToolNames.clear();
    startObserver(config);
    listenForRouteChanges(config);
    await scanForms(config);
    await scanOrphanInputs(config);
  })();
  waitForToolsUntil(discoveryPromise);
  await discoveryPromise;
}
function stopDiscovery() {
  observer?.disconnect();
  observer = null;
}
async function unregisterOrphanTools() {
  const entries = Array.from(orphanToolControllers.entries());
  orphanToolControllers.clear();
  registeredOrphanToolNames.clear();
  await Promise.all(entries.map(([name, controller]) => unregisterToolDefinition(name, controller)));
}

// src/index.ts
async function autoWebMCP(config) {
  const resolved = resolveConfig(config);
  setDebug(resolved.debug);
  if (resolved.debug) {
    console.debug("[auto-webmcp] Initializing", {
      webmcpSupported: isWebMCPSupported(),
      config: resolved
    });
  }
  await startDiscovery(resolved);
  return {
    destroy: async () => {
      stopDiscovery();
      await Promise.all([unregisterAll(), unregisterOrphanTools()]);
    },
    getTools: getAllRegisteredTools,
    isSupported: isWebMCPSupported()
  };
}
if (typeof window !== "undefined" && !window["__AUTO_WEBMCP_NO_AUTOINIT"]) {
  void autoWebMCP();
}
//# sourceMappingURL=auto-webmcp.cjs.js.map
