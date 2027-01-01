// SPDX-License-Identifier: GPL-3.0-or-later
// Wendet die Umwandlung auf die Seite an und beobachtet nachgeladene Inhalte.
//
//   start / stop             Schaltet die Verarbeitung ein bzw. aus.
//   replaceIn /              Ersetzt einen Text und merkt sich das Original, damit es beim
//     restoreOriginals         Ausschalten zurückkehrt.
//   isContested              Schleifenschutz gegen Seiten, die ihren Text zurücksetzen.
//   init                     Verarbeitet die Seite und startet die Observer.
//
// ── DOM-VERARBEITUNG ───────────────────────────────────────────────────────
//   isEditableNode /         Schließen Eingabefelder (input/textarea/contenteditable) und
//     acceptTextNode           Code (pre/code/kbd/samp, auch verschachtelt) aus.
//   processBatch /           Verarbeitet die sichtbaren Textknoten blockweise.
//     replaceGenderedLanguageInDOM
//   normalizeSplitMarkers*   Behandelt Formen, die HTML über mehrere Tags verteilt
//                            (z. B. "Lehrer<span>:innen</span>").
//   normalizeElementAttributes / normalizeAllAttributes  Normalisiert title, alt, aria-label …
//                            (auch placeholder an <input>; nur in contenteditable nicht).
//   normalizeDocumentTitle / normalizeMetaTags           Seitentitel & <meta>-Tags.
//   normalizeJsonLd*         Strukturierte Daten (JSON-LD) im <script>.
//   normalizeSvgText         Text innerhalb von SVG-Grafiken.
//   normalizeShadowDom       Web-Component-Bereiche (Shadow DOM, auch geschlossene), inkl. Observer.
//   watchUndefinedHosts /    Web Components, deren Code erst später lädt: werden gemerkt und
//     checkPendingHosts        nach dem Upgrade verarbeitet (sonst bliebe ihr Shadow DOM unbemerkt).
//
// ── OBSERVER (für dynamische Seiten) ───────────────────────────────────────
//   observeGenderedLanguage  Reagiert auf nachträglich eingefügten/geänderten Inhalt (SPAs).
//   observeHeadChanges       Beobachtet Titel/Meta im <head>.
(() => {
  "use strict";

  const {
    settings, debug, reStandaloneInMarker, reStandaloneInnenMarker, hasGenderCandidate,
    pageStems, collectConfirmedStems, stripInvisibleInCandidates, hasDoubletCandidate,
    normalizeGenderedText,
  } = globalThis.NOGENDER;

  let active = false;   // verarbeitet dieses Dokument gerade Text?

  // Statusmeldungen im Debug-Log nur für die eigentliche Seite, nicht für jeden
  // (Werbe-)iframe – Ersetzungen ("✓ …") werden weiterhin in allen Frames protokolliert.
  const IS_TOP_FRAME = typeof window !== "undefined" && window === window.top;

  // ─────────────────────────────────────────────────────────────
  // AUSGENOMMENE BEREICHE
  // ─────────────────────────────────────────────────────────────

  // Text in diesen Elementen (auch tief verschachtelt, z. B. Syntax-Highlighting in
  // <pre><code><span>…) wird nie verändert.
  const SKIP_SELECTOR = "script,style,noscript,textarea,input,select,code,pre,kbd,samp";

  // Bewusst NICHT enthalten: "value". An <input type="submit|button|reset"> wäre es die
  // Beschriftung, an Textfeldern aber der (vorausgefüllte) Feldinhalt. Erst ergänzen –
  // dann nur für Button-Typen –, wenn es auf echten Seiten Probleme macht.
  const NORMALIZABLE_ATTRIBUTES = [
    "title","alt","placeholder","aria-label",
    "aria-description","data-tooltip","data-title","data-original-title","label",
    "aria-placeholder","aria-valuetext","aria-roledescription","data-placeholder",
    "data-bs-title","data-bs-content","data-content","data-tippy-content",
    "data-tip","data-tooltip-content",
  ];

  const NORMALIZABLE_SELECTOR = NORMALIZABLE_ATTRIBUTES.map(a => "[" + a + "]").join(",");

  function isEditableNode(node) {
    let el = node.nodeType === Node.TEXT_NODE ? node.parentNode : node;
    while (el && el.nodeType === Node.ELEMENT_NODE) {
      if (el.nodeName === "INPUT" || el.nodeName === "TEXTAREA") return true;
      if (el.isContentEditable) return true;
      el = el.parentNode;
    }
    return false;
  }

  // Attribute wie placeholder/title/aria-label setzt die Seite selbst – auch an
  // <input>/<textarea>. Nur innerhalb eines contenteditable-Bereichs können sie aus
  // Nutzereingaben stammen; der editierbare Wurzelknoten selbst gehört noch zur Seite.
  function isUserEditableAttributeHost(el) {
    return !!el.parentElement?.isContentEditable;
  }

  // ─────────────────────────────────────────────────────────────
  // DOM-VERARBEITUNG
  // ─────────────────────────────────────────────────────────────

  let processed = new WeakSet();

  // Merkt sich je Knoten den Originaltext, damit stop() ihn ohne Neuladen zurückholen kann –
  // beim Neuladen gingen Eingaben in Formularen verloren. `slot` ist "#text" (Textknoten),
  // "#content" (Inhalt von <title>/<script>) oder ein Attributname.
  const originals = new WeakMap();   // Knoten → Map(slot → { original, replaced })

  function readSlot(node, slot) {
    return slot === "#text" ? node.nodeValue
      : slot === "#content" ? node.textContent
      : node.getAttribute(slot);
  }

  function writeSlot(node, slot, value) {
    if (slot === "#text") node.nodeValue = value;
    else if (slot === "#content") node.textContent = value;
    else node.setAttribute(slot, value);
  }

  function replaceIn(node, slot, replaced) {
    const current = readSlot(node, slot);
    if (!originals.has(node)) originals.set(node, new Map());
    const slots = originals.get(node);
    const earlier = slots.get(slot);
    // In zwei Schritten ersetzt: Es zählt der Text vor dem ersten.
    const original = earlier?.replaced === current ? earlier.original : current;
    slots.set(slot, { original, replaced });
    writeSlot(node, slot, replaced);
  }

  // Was die Seite seit dem Ersetzen selbst geändert hat, bleibt stehen.
  function restoreOriginals(root) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    for (let node = root; node; node = walker.nextNode()) {
      originals.get(node)?.forEach(({ original, replaced }, slot) => {
        if (readSlot(node, slot) === replaced) writeSlot(node, slot, original);
      });
      originals.delete(node);
      const shadow = node.nodeType === Node.ELEMENT_NODE && shadowRootOf(node);
      if (shadow) restoreOriginals(shadow);
    }
  }

  // Schleifenschutz: Manche Seiten setzen ihren Text sofort zurück, sobald er sich ändert.
  // Ohne Bremse ersetzen beide Seiten endlos im Wechsel. Wird derselbe Ausgangstext in mehr
  // als REPEAT_MAX Durchläufen kurz nacheinander ersetzt, ruht er für REPEAT_PAUSE_MS und wird
  // dann einmal erneut versucht – es geht nichts verloren, auch bei einem Fehlalarm.
  const REPEAT_MAX      = 30;
  const REPEAT_GAP_MS   = 1000;
  const REPEAT_PAUSE_MS = 2000;
  const repeats  = new Map();   // Ausgangstext → { pass, count, last, until }
  const deferred = new Map();   // Funktion → Set ihrer zurückgestellten Argumente
  let pass = 0;                 // laufender Durchlauf; mehrere Treffer in einem zählen einfach
  let deferredTimer = null;

  // Vor jedem Ersetzen aufrufen. true = jetzt nicht ersetzen; `retry(arg)` läuft später.
  function isContested(original, retry, arg) {
    const now = Date.now();
    let entry = repeats.get(original);
    if (!entry || now - Math.max(entry.last, entry.until) > REPEAT_GAP_MS) {
      if (repeats.size >= 500) {
        for (const [key, e] of repeats) {
          if (now - Math.max(e.last, e.until) > REPEAT_GAP_MS) repeats.delete(key);
        }
        if (repeats.size >= 500) repeats.clear();
      }
      entry = { pass: null, count: 0, last: now, until: 0 };
      repeats.set(original, entry);
    }
    if (now >= entry.until) {
      if (entry.pass !== pass) { entry.pass = pass; entry.count++; }
      entry.last = now;
      if (entry.count <= REPEAT_MAX) return false;
      entry.count = REPEAT_MAX - 1;              // nach der Pause genau ein neuer Versuch
      entry.until = now + REPEAT_PAUSE_MS;
    }
    if (!deferred.has(retry)) deferred.set(retry, new Set());
    deferred.get(retry).add(arg);
    deferredTimer ??= setTimeout(runDeferred, REPEAT_PAUSE_MS);
    return true;
  }

  function runDeferred() {
    deferredTimer = null;
    const jobs = [...deferred];
    deferred.clear();
    if (!active) return;
    pass++;
    for (const [retry, args] of jobs) for (const arg of args) retry(arg);
  }

  const processTextNode = node => processBatch([node]);

  // Gilt für den Erstdurchlauf UND für Knoten aus dem MutationObserver – Text, der
  // nachträglich in Code-Blöcke gestreamt wird (KI-Chats), bleibt so ebenfalls unberührt.
  function acceptTextNode(node) {
    if (!node.nodeValue?.trim()) return false;
    const p = node.parentNode;
    if (!p || p.nodeType !== Node.ELEMENT_NODE) return true;
    if (p.closest(SKIP_SELECTOR)) return false;
    return !isEditableNode(node);
  }

  const walkerFilter = {
    acceptNode: node => acceptTextNode(node) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT,
  };

  function collectPageStemsFrom(text) {
    const s = stripInvisibleInCandidates(text);
    if (hasGenderCandidate(s)) collectConfirmedStems(s, pageStems);
  }

  // Vorab-Scan der ganzen Seite, BEVOR Text ersetzt wird: So profitiert auch ein
  // "Maurer: innen" oben auf der Seite von einem "Maurer:innen" weiter unten.
  function collectPageStems(root) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, walkerFilter);
    let node;
    while ((node = walker.nextNode())) collectPageStemsFrom(node.nodeValue);
  }

  function processBatch(nodes) {
    const todo = nodes.filter(n => n.isConnected && !processed.has(n) && acceptTextNode(n));
    if (!todo.length) return;
    const originals = todo.map(n => n.nodeValue);
    originals.forEach(collectPageStemsFrom);     // nachgeladene Inhalte ergänzen die Belege
    todo.forEach((node, i) => {
      const original = originals[i];
      const replaced = normalizeGenderedText(original);
      if (replaced !== original) {
        if (isContested(original, processTextNode, node)) return;
        replaceIn(node, "#text", replaced);
        if (settings.debug) {
          debug("✓", JSON.stringify(original.trim()), "→", JSON.stringify(replaced.trim()));
        }
      }
      processed.add(node);
    });
  }

  async function replaceGenderedLanguageInDOM(root) {
    if (!root) root = document.documentElement;
    normalizeSplitMarkers(root);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, walkerFilter);
    const CHUNK = 150;
    let batch = [], node;
    while (active && (node = walker.nextNode())) {
      if (processed.has(node)) continue;
      batch.push(node);
      if (batch.length >= CHUNK) {
        processBatch(batch);
        batch = [];
        await new Promise(r => setTimeout(r, 0));
      }
    }
    if (batch.length) processBatch(batch);
  }

  // ─────────────────────────────────────────────────────────────
  // SPLIT-MARKER-NORMALISIERUNG
  // ─────────────────────────────────────────────────────────────

  const reStemEndFix = new RegExp("[\\p{L}]{2,}\\s*$", "u");

  function normalizeSplitMarkersInElement(element) {
    if (!element?.childNodes || element.childNodes.length < 2) return;
    if (element.nodeType === Node.ELEMENT_NODE && element.closest(SKIP_SELECTOR)) return;
    if (isEditableNode(element)) return;

    const getInline = node => {
      if (!node) return null;
      if (node.nodeType === Node.TEXT_NODE)
        return node.nodeValue ? { node, text: node.nodeValue } : null;
      if (node.nodeType !== Node.ELEMENT_NODE || node.matches(SKIP_SELECTOR)) return null;
      if (node.childNodes.length === 1 && node.firstChild.nodeType === Node.TEXT_NODE) {
        const t = node.firstChild.nodeValue || "";
        return t ? { node: node.firstChild, text: t } : null;
      }
      return null;
    };

    const nodes = Array.from(element.childNodes);
    for (let i = 0; i < nodes.length - 1; i++) {
      const cur = getInline(nodes[i]);
      if (!cur || !reStemEndFix.test(cur.text)) continue;

      let markerText = "";
      const markerNodes = [];
      for (let j = i + 1; j < nodes.length && markerNodes.length < 4; j++) {
        const mi = getInline(nodes[j]);
        if (!mi) break;
        markerText += mi.text;
        markerNodes.push(mi.node);
        if (markerText.length > 14) break;
        if (reStandaloneInMarker.test(markerText) || reStandaloneInnenMarker.test(markerText)) {
          const combined = cur.text + markerText;
          const replaced = normalizeGenderedText(combined);
          if (replaced !== combined) {
            if (isContested(combined, normalizeSplitMarkersInElement, element)) return;
            replaceIn(cur.node, "#text", replaced);
            markerNodes.forEach(n => replaceIn(n, "#text", ""));
          }
          break;
        }
      }
    }
  }

  function normalizeSplitMarkers(root) {
    if (!root) root = document.documentElement;
    const candidates = new Set();

    const addCandidate = el => {
      if (!el || el.nodeType !== Node.ELEMENT_NODE) return;
      if (el.closest(SKIP_SELECTOR)) return;
      candidates.add(el);
    };

    if (root.nodeType === Node.ELEMENT_NODE) addCandidate(root);

    try {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
      let n;
      while ((n = walker.nextNode())) {
        addCandidate(n.parentNode);
      }
    } catch {}

    candidates.forEach(normalizeSplitMarkersInElement);
  }

  // ─────────────────────────────────────────────────────────────
  // ATTRIBUTE, META, SVG, JSON-LD, SHADOW DOM
  // ─────────────────────────────────────────────────────────────

  function normalizeElementAttributes(element) {
    if (!element?.hasAttributes || isUserEditableAttributeHost(element)) return;
    for (const attr of NORMALIZABLE_ATTRIBUTES) {
      if (!element.hasAttribute(attr)) continue;
      const orig = element.getAttribute(attr);
      if (!orig?.trim()) continue;
      const repl = normalizeGenderedText(orig);
      if (repl !== orig && !isContested(orig, normalizeElementAttributes, element)) {
        replaceIn(element, attr, repl);
      }
    }
  }

  function normalizeAllAttributes(root) {
    if (!root) root = document.documentElement;
    if (root.nodeType === Node.ELEMENT_NODE) normalizeElementAttributes(root);
    try { root.querySelectorAll?.(NORMALIZABLE_SELECTOR).forEach(normalizeElementAttributes); } catch {}
  }

  function normalizeDocumentTitle(doc = document) {
    const title = doc?.head?.querySelector("title");
    if (!title) return;
    const orig = title.textContent;
    const r = normalizeGenderedText(orig);
    if (r !== orig && !isContested(orig, normalizeDocumentTitle, doc)) replaceIn(title, "#content", r);
  }

  function normalizeMetaTags(doc = document) {
    doc?.head?.querySelectorAll("meta[name], meta[property]").forEach(meta => {
      const orig = meta.getAttribute("content");
      if (!orig) return;
      const r = normalizeGenderedText(orig);
      if (r !== orig && !isContested(orig, normalizeMetaTags, doc)) replaceIn(meta, "content", r);
    });
  }

  const JSON_LD_SKIP = new Set(["@id","url","sameAs","contentUrl","embedUrl","thumbnailUrl"]);

  function normalizeJsonLdValue(v, k, state) {
    if (typeof v === "string") {
      if (k && JSON_LD_SKIP.has(k)) return v;
      const r = normalizeGenderedText(v);
      if (r !== v) state.changed = true;
      return r;
    }
    if (Array.isArray(v)) return v.map(e => normalizeJsonLdValue(e, undefined, state));
    if (v && typeof v === "object") {
      const out = {};
      for (const [ck, cv] of Object.entries(v)) out[ck] = normalizeJsonLdValue(cv, ck, state);
      return out;
    }
    return v;
  }

  function normalizeJsonLdScripts(root = document) {
    const scope = root?.querySelectorAll ? root : root?.ownerDocument;
    scope?.querySelectorAll("script[type='application/ld+json']").forEach(s => {
      const orig = s.textContent;
      if (!orig?.trim()) return;
      try {
        // Nur zurückschreiben, wenn sich ein Text geändert hat – sonst würde jedes
        // formatierte JSON-LD ohne Grund kompaktiert (und der Head-Observer erneut ausgelöst).
        const state = { changed: false };
        const value = normalizeJsonLdValue(JSON.parse(orig), undefined, state);
        if (state.changed && !isContested(orig, normalizeJsonLdScripts, root)) {
          replaceIn(s, "#content", JSON.stringify(value));
        }
      } catch {}
    });
  }

  function normalizeSvgText(root) {
    try {
      root?.querySelectorAll?.("text, tspan, textPath").forEach(el => {
        const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
        let n;
        while ((n = w.nextNode())) {
          const r = normalizeGenderedText(n.nodeValue || "");
          if (r !== n.nodeValue && !isContested(n.nodeValue, processTextNode, n)) replaceIn(n, "#text", r);
        }
      });
    } catch {}
  }

  // Firefox gibt Content-Scripts über openOrClosedShadowRoot auch geschlossene Shadow Roots
  // (attachShadow({ mode: "closed" })), die el.shadowRoot verbirgt.
  function shadowRootOf(el) {
    return el?.openOrClosedShadowRoot ?? el?.shadowRoot ?? null;
  }

  function normalizeShadowDom(root) {
    const proc = el => {
      const shadow = shadowRootOf(el);
      if (!shadow) return;
      replaceGenderedLanguageInDOM(shadow);
      normalizeAllAttributes(shadow);
      normalizeSvgText(shadow);
      normalizeJsonLdScripts(shadow);
      // Auch nachgeladene Inhalte im Shadow DOM erfassen (Observer reichen nicht hinein).
      if (!observedRoots.has(shadow)) {
        observedRoots.add(shadow);
        observeGenderedLanguage(shadow);
      }
      watchUndefinedHosts(shadow);
      shadow.querySelectorAll("*").forEach(proc);
    };
    if (root?.nodeType === Node.ELEMENT_NODE) proc(root);
    try { root?.querySelectorAll?.("*").forEach(proc); } catch {}
    if (root) watchUndefinedHosts(root);
  }

  // Web Components, deren Code erst später lädt (Lazy Loading, Code-Splitting – etwa ein Forum
  // am Artikelende), bekommen ihren Shadow Root erst beim "Upgrade". Das löst keine Mutation
  // aus, die ein Observer sähe. Solche noch undefinierten Elemente (":not(:defined)") werden
  // gemerkt und nachgeprüft, bis sie definiert sind; dann wird ihr Shadow DOM verarbeitet und
  // beobachtet. Ohne Anlass wird die Prüfung seltener (bis alle 2 s); Scrollen, Klicks und
  // DOM-Änderungen – die üblichen Auslöser fürs Nachladen – machen sie wieder schnell.
  const PENDING_MIN_MS = 250, PENDING_MAX_MS = 2000;
  const pendingHosts = new Set();
  let pendingTimer = null;
  let pendingDelay = PENDING_MIN_MS;

  function watchUndefinedHosts(root) {
    try {
      if (root.nodeType === Node.ELEMENT_NODE && root.matches(":not(:defined)")) pendingHosts.add(root);
      root.querySelectorAll(":not(:defined)").forEach(el => pendingHosts.add(el));
    } catch {}
    wakePendingCheck();
  }

  function wakePendingCheck() {
    if (!pendingHosts.size || (pendingTimer && pendingDelay === PENDING_MIN_MS)) return;
    clearTimeout(pendingTimer);
    pendingDelay = PENDING_MIN_MS;
    pendingTimer = setTimeout(checkPendingHosts, pendingDelay);
  }

  function checkPendingHosts() {
    pendingTimer = null;
    if (!active) return;
    for (const el of pendingHosts) {
      if (!el.isConnected) pendingHosts.delete(el);      // wird es neu eingefügt, meldet es der Observer
      else if (el.matches(":defined")) {
        pendingHosts.delete(el);
        normalizeShadowDom(el);                          // kann verschachtelte Elemente nachmelden
      }
    }
    if (!pendingHosts.size || pendingTimer) return;
    pendingDelay = Math.min(pendingDelay * 2, PENDING_MAX_MS);
    pendingTimer = setTimeout(checkPendingHosts, pendingDelay);
  }

  const WAKE_EVENTS = ["scroll", "click"];
  const WAKE_OPTIONS = { capture: true, passive: true };

  // ─────────────────────────────────────────────────────────────
  // MUTATIONOBSERVER (debounced)
  // ─────────────────────────────────────────────────────────────

  const observers = [];                 // alle aktiven Observer – stop() trennt sie
  let observedRoots = new WeakSet();    // Shadow Roots mit eigenem Observer

  function observeGenderedLanguage(root) {
    if (!root?.ownerDocument) return;

    const pendingText  = new Set();
    const pendingElems = new Set();
    const pendingAttrs = new Set();
    let rafId = null;
    let isFlushing = false;

    const getTopLevelElements = elements => {
      // Nur die Vorfahren prüfen statt jedes Element mit jedem zu vergleichen: Seiten fügen
      // manchmal Tausende Elemente auf einmal ein.
      return [...elements].filter(el => {
        if (!el?.isConnected) return false;
        for (let p = el.parentNode; p; p = p.parentNode) if (elements.has(p)) return false;
        return true;
      });
    };

    const flush = () => {
      rafId = null;
      if (isFlushing || !active) return;
      pass++;

      for (const el of pendingAttrs) normalizeElementAttributes(el);
      pendingAttrs.clear();

      const texts = [...pendingText];
      const elems = getTopLevelElements(pendingElems);
      pendingText.clear();
      pendingElems.clear();

      isFlushing = true;

      (async () => {
        if (texts.length) processBatch(texts);
        for (const el of elems) {
          if (!active) break;
          await replaceGenderedLanguageInDOM(el);
          if (!active) break;                    // inzwischen ausgeschaltet
          normalizeAllAttributes(el);
          normalizeSvgText(el);
          normalizeJsonLdScripts(el);
          normalizeShadowDom(el);
        }
      })().finally(() => {
        isFlushing = false;
        if (pendingText.size || pendingElems.size || pendingAttrs.size) schedule();
      });
    };

    const schedule = () => { if (!rafId) rafId = requestAnimationFrame(flush); };

    const observer = new MutationObserver(mutations => {
      for (const m of mutations) {
        for (const node of m.addedNodes) {
          if (isEditableNode(node)) {
            // Inhalt bleibt tabu, Attribute (z. B. placeholder) werden trotzdem normalisiert.
            if (node.nodeType === Node.ELEMENT_NODE) pendingAttrs.add(node);
            continue;
          }
          if (node.nodeType === Node.TEXT_NODE && !processed.has(node))
            pendingText.add(node);
          else if (node.nodeType === Node.ELEMENT_NODE && !processed.has(node))
            pendingElems.add(node);
        }
        if (m.type === "characterData" &&
            m.target.nodeType === Node.TEXT_NODE &&
            !isEditableNode(m.target)) {
          if (processed.has(m.target)) {
            // Text wurde extern geändert (z.B. React-Hydration) –
            // erneut prüfen ob Gendering vorhanden
            const value = m.target.nodeValue || "";
            if (hasGenderCandidate(value) || (settings.doublets && hasDoubletCandidate(value))) {
              processed.delete(m.target);
              pendingText.add(m.target);
            }
          } else {
            pendingText.add(m.target);
          }
        }
        if (m.type === "attributes" &&
            m.target.nodeType === Node.ELEMENT_NODE &&
            NORMALIZABLE_ATTRIBUTES.includes(m.attributeName)) {
          pendingAttrs.add(m.target);
        }
      }
      if (pendingText.size || pendingElems.size || pendingAttrs.size) schedule();
      wakePendingCheck();
    });

    observer.observe(root, {
      childList: true, subtree: true, attributes: true,
      attributeFilter: NORMALIZABLE_ATTRIBUTES, characterData: true,
    });
    observers.push(observer);
  }

  function observeHeadChanges(doc = document) {
    if (!doc?.head) return;
    // Gebündelt: Werbe-/Tracking-Skripte ändern den <head> oft dutzendfach pro Sekunde.
    let queued = false;
    const run = () => {
      queued = false;
      if (!active) return;
      pass++;
      normalizeDocumentTitle(doc);
      normalizeMetaTags(doc);
      normalizeJsonLdScripts(doc);
    };
    const observer = new MutationObserver(() => {
      if (!queued) { queued = true; setTimeout(run, 50); }
    });
    observer.observe(doc.head, {
      childList: true, subtree: true, attributes: true, characterData: true,
      attributeFilter: ["content"],
    });
    observers.push(observer);
  }

  // ─────────────────────────────────────────────────────────────
  // START / STOP / INIT (wird nach Config-Laden aufgerufen)
  // ─────────────────────────────────────────────────────────────

  function start() {
    if (active) return;
    active = true;
    init().catch(err => debug("Fehler bei der Verarbeitung:", err));
  }

  // Schaltet ab und stellt den Originaltext wieder her.
  function stop() {
    if (!active) return;
    active = false;
    observers.splice(0).forEach(o => o.disconnect());
    observedRoots = new WeakSet();
    pageStems.clear();
    pendingHosts.clear();
    clearTimeout(pendingTimer);
    pendingTimer = null;
    repeats.clear();
    deferred.clear();
    clearTimeout(deferredTimer);
    deferredTimer = null;
    WAKE_EVENTS.forEach(type => window.removeEventListener(type, wakePendingCheck, WAKE_OPTIONS));
    processed = new WeakSet();
    if (document.documentElement) restoreOriginals(document.documentElement);
  }

  async function init() {
    const root = document.documentElement;
    if (!root) return;
    // Observer zuerst: Was die Seite während des (asynchronen) Erstdurchlaufs nachlädt
    // oder ändert, geht so nicht verloren.
    observeGenderedLanguage(root);
    observeHeadChanges();
    WAKE_EVENTS.forEach(type => window.addEventListener(type, wakePendingCheck, WAKE_OPTIONS));
    collectPageStems(root);
    normalizeDocumentTitle();
    normalizeMetaTags();
    normalizeJsonLdScripts();
    normalizeAllAttributes(root);
    normalizeSvgText(root);
    normalizeShadowDom(root);
    await replaceGenderedLanguageInDOM(root);
    if (IS_TOP_FRAME) debug("NoGender v" + browser.runtime.getManifest().version + " aktiv auf:", location.hostname);
  }

  const isActive = () => active;

  Object.assign(globalThis.NOGENDER, {
    IS_TOP_FRAME, start, stop, isActive,
  });
})();
