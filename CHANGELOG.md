# Changelog

All notable changes to this project will be documented in this file.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).
This project uses [Semantic Versioning](https://semver.org/).

---

## [0.8.0] - 2026-12-17

### New Features
- Dual WebMCP registration surface: prefers `window.toolManager` (W3C PR #416, packaging `description`, `inputSchema`, `outputSchema`, and `annotations` under `naturalLanguageProperties`), with seamless fallback to `document.modelContext` (Chrome Origin Trial) and legacy `navigator.modelContext`.
- Async readiness via `waitForToolsUntil()` (Chrome 160+) on initial discovery and SPA route changes (`pushState`, `replaceState`, `popstate`, `hashchange`).
- `untrustedContentHint` annotation: auto-inferred for user-generated content forms (comments, reviews, replies, feedback, forum/discussion posts, tickets) and overridable with `data-webmcp-untrusted="true|false"`.
- Implemented `declarativeMode: 'augment'`: keeps Chrome's native declarative registration for forms with `toolname`, attaches `SubmitEvent.agentInvoked` + `respondWith()` sanitization/redaction so hidden and sensitive fields never leak, and emits debug compliance warnings.
- Debug compliance warnings for deprecated `toolparamtitle` (removed in Chrome 148), `toolautosubmit` paired with `consequentialHint`, and sensitive fields exposed on native declarative forms.

### Changed
- Lifecycle events (`toolactivated`, `toolcancel`) are now dispatched on `document.modelContext` / `window.toolManager` (when it is an `EventTarget`) with `event.toolName` per updated Chrome WebMCP docs, while continuing to dispatch on `window` with `event.detail.toolName` for backward compatibility.
- Orphan-input tools now match form tools: include `title`, honour `AbortSignal` (`status: "cancelled"` and `toolcancel`), and return the two-item structured `ExecuteResult` with `requires_user`.
- Renewed the `autowebmcp.dev` Chrome WebMCP Origin Trial token across all 12 site pages (valid through 2027-05-25).

## [0.7.0] - 2026-09-23

### New Features
- Singapore pack (`auto-webmcp/packs/sg`, `dist/packs/sg.iife.js`): formats UEN, postal code and phone; redacts passport and date of birth. NRIC/FIN remains a core block.
- UK pack (`auto-webmcp/packs/gb`, `dist/packs/gb.iife.js`): redacts National Insurance number, NHS number (mod 11 check), UTR, bank account, passport, driving licence and date of birth; formats sort code, company number, UK VAT (mod 97 / 9755 check), postcode and phone.

## [0.6.0] - 2026-09-23

### New Features
- Razorpay Checkout adapter: `auto-webmcp/adapters/razorpay` (ESM, CJS) and `dist/adapters/razorpay.iife.js` (`AutoWebMCPRazorpay`). Registers `get_plans`, `start_subscription`, `get_subscription_status`, `cancel_subscription`, and Orders tools (`get_order_summary`, `start_payment`, `get_payment_status`) from merchant-supplied hooks.
- Checkout outcomes: `submitted`, `dismissed`, `failed`, `awaiting_user_action`, `cancelled`. A failed attempt is only final when the user closes Checkout, so retries inside the modal are reported correctly.
- `cancel_subscription` asks the user to confirm in-page by default (`confirmCancel: false` to disable).
- `openRazorpayCheckout()` exported for merchants who want the same promise-based Checkout for their own buttons.

Verified end to end in Razorpay test mode on Chrome 152 (UPI `success@razorpay`, subscription reached `active`).

## [0.5.0] - 2026-09-23

### Security
- Tool results only include fields in the tool schema. Hidden inputs (CSRF tokens) and password values were previously returned in `filled_fields` and `existing_values`.
- Core sensitive-field rules, always on: passwords, one-time codes, secret PINs, security answers, card number, CVV and expiry, Aadhaar, US SSN, Singapore NRIC/FIN, Dutch BSN, Irish PPSN and Belgian national register numbers are never exposed to agents.
- Tools with blocked or redacted fields get `consequentialHint`, list the fields in the description, and return them in `requires_user`.

### New Features
- Country packs: `auto-webmcp/packs/in` (India) and `auto-webmcp/packs/us` (United States). Redact personal identifiers in results; add JSON Schema patterns and hints; checksum warnings (`invalid_format`) for GSTIN, ABA routing, EIN and NPI.
- IIFE pack bundles (`dist/packs/<id>.iife.js`) queue themselves on `window.__AUTO_WEBMCP_PACKS`.
- `data-webmcp-sensitive="allow|redact|block"` per-field override.

### Changed
- Console logging is silent unless `debug: true`.
- `package.json` exports list `types` first so TypeScript resolves declarations.

## [0.4.0] - 2026-09-23

### Changed (breaking)
- Registers on `document.modelContext` (falls back to `navigator.modelContext`); unregisters by aborting the registration signal.
- Select, radio and datalist schemas use `anyOf` with `{ type, const, title }` instead of `oneOf`.
- Inferred tool names are capped at 30 characters; `outputSchema` is no longer sent.

### New Features
- `consequentialHint` inference, tool `title`, execute honours the agent's `AbortSignal` (`status: "cancelled"`), debug warnings for Chrome character budgets.

Releases 0.3.16 to 0.3.24 are described in their commit messages.

---

## [0.3.15] — 2026-03-31

### New Features

- **Dynamic modal detection.** The MutationObserver now watches for DOM additions that contain orphan-eligible inputs (not inside any `<form>`). When such nodes are added (e.g. Salesforce Lightning "New Opportunity" modal, any SPA dialog), it schedules a debounced re-run of `scanOrphanInputs` so fields that appear after page load are discovered and registered automatically.

- **`button[role="combobox"]` support.** JS-powered dropdowns (Salesforce Lightning Stage/Type/Lead Source, Atlaskit Select) use a `<button role="combobox">` that opens a listbox instead of a native `<select>`. These are now included in the orphan scanner and exposed as string schema fields. Filling them clicks the button to open the listbox, waits for options to render (up to 1s), and clicks the matching option by `data-value`, `aria-label`, or text content.

- **"save" added to submit button recognition.** The SUBMIT_TEXT_RE now includes "save", covering Salesforce Lightning (`<button type="button">Save</button>`), CRMs, and any app that uses "Save" as the primary action label instead of "Submit".

### Bug Fixes

- **Always-enabled submit buttons now click immediately.** The orphan auto-submit logic previously polled for `[type="submit"]` (up to 2s), which always timed out for Salesforce-style `type="button"` save buttons. It now checks the captured `submitBtn` DOM reference first (enabled + visible = click now), then falls back to the typed-selector poll, then to a text-matched button search.

- **Orphan tool double-registration prevented.** When the MutationObserver fires multiple times for the same modal opening, `scanOrphanInputs` is called multiple times. Tools already registered are now skipped, preventing duplicate `registerTool` calls.

---

## [0.3.14] — 2026-03-31

### Bug Fixes

- **LinkedIn post now works end-to-end.** Two bugs fixed:
  1. The AI sends the tool name as `"post: (8) Feed | LinkedIn"` (reading the `"name: description"` format from the navigate summary). Background.js now resolves this to the registered name `"post"` before looking up the execute handler and submit button reference.
  2. An empty Quill/ProseMirror editor contains `<p><br></p>` whose `textContent` is `'\n'` (length 1). The paste-success check `textContent.length > 0` was falsely returning true, causing all real insertion strategies to be skipped. The check now uses `.trim().length > 0`.

- **Three additional `fillAriaField` fallback strategies added.** After paste (Draft.js) and execCommand (React), two new fallbacks try: a direct `beforeinput` InputEvent with `inputType: 'insertText'` and `data` set (for ProseMirror-based editors), and a direct `textContent` assignment (for MutationObserver-based editors). This makes contenteditable fill more robust across all rich text editor frameworks.

---

## [0.3.12] — 2026-03-30

### New Features

- **Gmail (and all `[role="button"]` apps) now work.** Submit button discovery and the background.js click loop now query `button, [role="button"]`, covering Gmail's `<div role="button">Send</div>` and any other app that uses ARIA button roles instead of native `<button>` elements.

### Bug Fixes

- **False "Form submitted" on SPA hash changes fixed.** Gmail updates the URL hash when the compose window opens (`#compose` to `#inbox?compose=ID`), which was incorrectly detected as a successful navigation. Navigation detection now checks whether the path or hash-path changed, not just any string difference in the full URL.

---

## [0.3.11] — 2026-03-30

### Bug Fixes

- **Twitter/X tweet posting now works end-to-end.** The previous paste simulation dispatched `ClipboardEvent` correctly but Draft.js (Twitter's editor) requires `clipboardData` to be readable inside the event handler. The fix: use `execCommand('insertText')` as primary for the text insertion, then dispatch a synthetic `input` event with `inputType: 'insertText'` so Draft.js updates its internal EditorState and enables the Post button.

- **background.js click: text-matched button fallback added.** After the 3-second poll for `__pendingSubmitBtns` and typed submit buttons, a final fallback searches for enabled text-matched buttons (`post`, `tweet`, `publish`, etc.), preferring those inside a `[role="dialog"]` or `[aria-modal]` container to avoid clicking an unrelated sidebar button with the same label.

---

## [0.3.10] — 2026-03-30

### New Features

- **contenteditable / ARIA textbox support.** The orphan scanner now detects `[role="textbox"]`, `[role="searchbox"]`, and `[contenteditable="true"]` elements outside `<form>` tags (e.g. Twitter/X compose box). Schema keys are inferred from `aria-label` or `placeholder`.

- **React contenteditable fill fixed.** Filling a contenteditable div now uses `document.execCommand('insertText')` with a pre-selected range, which fires the native `InputEvent` that React's synthetic event system listens to. The old `textContent =` assignment silently failed for React-controlled editors.

- **Container-scoped submit button fallback.** When no typed submit button is found in an orphan group container, the scanner now tries text-matched buttons within the container before falling back to a page-wide search. This ensures the compose dialog's "Post" button is used instead of an unrelated sidebar button with the same label.

---

## [0.3.9] — 2026-03-30

### Bug Fixes

- **Duplicate tool name overwrite fixed.** When two orphan input groups resolved to the same name, the second registration silently replaced the first, leaving an execute handler with no mapped fields. Groups with zero inputs matched to schema keys are now skipped.

- **Submit button reference exposed for all registered tools.** `registerForm` now stores the submit button in `window.__pendingSubmitBtns[toolName]`, matching what the orphan path already did. Background.js can now click form-based tools via direct DOM reference rather than CSS selector fallback.

- **Primer/React design system button support.** `button[data-variant="primary"]` added to the orphan grouping and submit selectors, covering GitHub, Primer-based apps, and other React design systems that use `type="button"` with a variant class instead of `type="submit"`.

- **Disabled submit button fallback in orphan grouping.** When no enabled submit button is found in a container, the grouping algorithm now considers disabled `[type="submit"]` and `[data-variant="primary"]` buttons as container anchors. The execute handler polls up to 2s for the button to become enabled before clicking.

---

## [0.3.8] — 2026-03-27

### Bug Fixes

- **Fixed orphan grouping regression (GitHub issues, Twitter).** Removed `button:not([type])` from the grouping selector — it was matching tab/nav buttons (e.g. GitHub's "Preview" markdown tab) and splitting inputs that belong together into separate single-field groups. Only `[type="submit"]` (even disabled) and text-matched buttons now anchor orphan groups.

- **Skip auto-generated framework IDs for schema keys.** React and similar frameworks assign IDs like `_r_1_` and `:r0:` that carry no semantic meaning. These are now skipped so `aria-label` or placeholder text produces a meaningful schema key (e.g. `title` instead of `r_1`).

---

## [0.3.7] — 2026-03-27

### Bug Fix

- **Orphan field key mismatch fixed (GitHub issues, GitLab, Bitbucket, Rails apps).** Fields with namespaced `name` attributes like `issue[title]` were never filled because the schema stored the raw key `issue[title]` while the execute handler sanitized it to `issue_title`. Both now use sanitized keys, so parameters from agents correctly map to the right DOM elements.

### New Features

- **Orphan tools now auto-submit after filling.** When `autoSubmit` is enabled, the orphan execute handler polls for the submit button to become enabled (up to 2 seconds, handles React/Vue re-renders) and clicks it, matching the behavior of regular form tools. When the button remains disabled, a descriptive message is returned so agents can ask for missing required input.

- **JSON Schema 2020-12 dialect declared.** All generated `inputSchema` objects now include `"$schema": "https://json-schema.org/draft/2020-12/schema"`, making the library spec-compliant with validators and future Chrome enforcement.

- **Orphan groups inherit tool annotations.** `analyzeOrphanInputGroup()` now calls `inferOrphanAnnotations()` to set `readOnlyHint`/`idempotentHint` from search-like submit button text and `destructiveHint` from delete/remove/cancel text, matching the annotation inference already done for regular forms.

---

## [0.2.0] — 2026-03-21

### Breaking Changes

- **`ExecuteResult` format changed** to match the WebMCP spec.
  Before: `{ success: true, data: {...}, url: "..." }`
  After: `{ content: [{ type: "text", text: "..." }] }`
  If you were reading the return value of the `execute` callback, update your handler accordingly.

- **Forms with `toolname` are no longer skipped.** Previously, a form with a native `toolname` attribute was excluded on the assumption the browser would handle it. Now, auto-webmcp enhances those forms (adds inferred description if missing) and registers them via the imperative API. If you relied on the skip behavior, add `data-no-webmcp` to opt out instead.

### New Features

- **Native attribute support** — reads Chrome 146 WebMCP spec attributes as primary values:
  - `toolname` on `<form>` → tool name
  - `tooldescription` on `<form>` → tool description
  - `toolparamdescription` on `<input>`/`<select>`/`<textarea>` → field description
  - `toolautosubmit` on `<form>` → auto-submit on agent invocation
  - `data-webmcp-*` attributes remain as fallbacks

- **`oneOf` in select and radio schemas** — select options and radio buttons now emit `oneOf: [{ const, title }]` alongside `enum`, so agents can see human-readable labels (e.g. `"Economy"`) alongside values (e.g. `"economy"`).

- **`toolactivated` event** — `window` receives a `CustomEvent('toolactivated', { detail: { toolName } })` after an agent fills a form.

- **`toolcancel` event** — `window` receives a `CustomEvent('toolcancel', { detail: { toolName } })` when a form is reset.

- **Debug-mode quality warnings** — when `debug: true`, logs warnings to console if a tool has a generic name, no meaningful description, or a description with negative instructions.

### Tests

- 9 new tests (32 total, all passing)
- New fixture: `tests/fixtures/native-attrs.html`

---

## [0.1.2] — 2026-02-23

- Add OG image and social meta tags for autowebmcp.dev
- Fix og:title

## [0.1.1] — 2026-02-23

- GitHub Pages / CNAME setup for autowebmcp.dev

## [0.1.0] — 2026-02-23

Initial release.

- Auto-registers all HTML forms as WebMCP tools via `navigator.modelContext.registerTool()`
- Infers tool name, description, and JSON Schema from DOM
- MutationObserver support for SPAs and dynamic forms
- Optional LLM enrichment (Claude / Gemini) for richer descriptions
- `data-webmcp-*` attributes for per-form overrides
- `data-no-webmcp` to exclude forms
- Graceful degradation when WebMCP is unavailable
