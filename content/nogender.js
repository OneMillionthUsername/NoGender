// SPDX-License-Identifier: GPL-3.0-or-later
// NoGender – ersetzt künstlich gegenderte Formen (Ärzt:in, Lehrer*innen, …) durch natürliches Deutsch.
// Natürliche Formen (Ärztin, Lehrerinnen, meine Freundinnen, …) werden NIE angetastet.
// Copyright (C) 2026 Dean Marinov. Lizenz: GNU GPL v3 oder später (siehe LICENSE).
//
// Einstieg: lädt die Einstellungen, startet die Verarbeitung und reagiert auf Änderungen.
//
// Verarbeitungs-Pipeline: sichtbaren Text einsammeln → per Vorfilter prüfen, ob
// Gendering vorkommt → mit spezialisierten Mustern die gegenderten Stellen finden →
// den Wortstamm in natürliches Deutsch auflösen → Groß-/Kleinschreibung und
// (Dativ-)Kasus setzen → zurückschreiben. Ein MutationObserver wiederholt die
// Verarbeitung für nachgeladene Inhalte (z. B. auf React-/SPA-Seiten).
//
// Aufbau (Ladereihenfolge wie in manifest.json):
//   settings.js      Einstellungen, Seitenadresse, Debug-Ausgabe
//   person-words.js  Personenwörter aus dem Wiktionary (erzeugt)
//   lexicon.js       kuratierte Wörterbücher und Nachschlagen
//   forms.js         Plural, Singular, Kasus, Komposita, Partizipien
//   patterns.js      Erkennungsmuster und ihre Anwendung
//   doublets.js      Doppelnennungen
//   normalize.js     Umwandlung eines Textes
//   dom.js           Verarbeitung der Seite, Observer
//   nogender.js      diese Datei
(() => {
  "use strict";

  const {
    settings, hostMatches, debug, IS_TOP_FRAME, start, stop, isActive,
  } = globalThis.NOGENDER;

  // ─────────────────────────────────────────────────────────────
  // KONFIGURATION – aus browser.storage.local laden
  // ─────────────────────────────────────────────────────────────

  const DEFAULT_CONFIG = {
    enabled: true,
    blockedDomains: [],
    participles: true,   // Partizip-Substantive (Studierende → Studenten) zurückbauen
    doublets: true,      // Doppelnennungen (Bürgerinnen und Bürger → Bürger) kürzen
  };

  function isBlockedDomain(cfg) {
    return hostMatches(cfg.blockedDomains || []);
  }

  // Meldet dem Hintergrundskript, ob dieser Tab gerade bearbeitet wird – es graut das
  // Toolbar-Icon aus, wenn nicht (ausgeschaltet oder Seite ausgeschlossen).
  function reportStatus() {
    if (!IS_TOP_FRAME) return;
    try {
      browser.runtime.sendMessage({ type: "nogender_status", active: isActive() })?.catch(() => {});
    } catch {}
  }

  // Aus dem Seiten-Cache (Zurück/Vorwärts) zurückgeholt: Das Skript läuft nicht neu,
  // das Tab-Icon wurde aber zurückgesetzt.
  window.addEventListener("pageshow", e => { if (e.persisted) reportStatus(); });

  browser.storage.local.get("nogender_debug").then(r => {
    settings.debug = !!r.nogender_debug;
  }).catch(() => {});

  // Auf Konfigurationsänderungen reagieren (z.B. Domain im Popup hinzugefügt)
  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;

    if (changes.nogender_debug) {
      settings.debug = !!changes.nogender_debug.newValue;
    }

    if (!changes.nogender_config) return;
    const newCfg = { ...DEFAULT_CONFIG, ...(changes.nogender_config.newValue ?? {}) };
    const participlesChanged = (newCfg.participles !== false) !== settings.participles;
    const doubletsChanged    = (newCfg.doublets !== false) !== settings.doublets;
    settings.participles = newCfg.participles !== false;
    settings.doublets    = newCfg.doublets !== false;
    const willBeActive = !!newCfg.enabled && !isBlockedDomain(newCfg);

    // Alles wirkt ohne Neuladen, sonst gingen Eingaben in Formularen verloren: stop() stellt
    // den Originaltext wieder her, start() verarbeitet die Seite (neu).
    const wasActive = isActive();
    if (wasActive && (!willBeActive || participlesChanged || doubletsChanged)) stop();
    if (willBeActive) start();
    if (wasActive !== willBeActive) reportStatus();
  });

  // Konfiguration laden, dann starten
  browser.storage.local.get("nogender_config").then(result => {
    const cfg = { ...DEFAULT_CONFIG, ...(result.nogender_config ?? {}) };
    settings.participles = cfg.participles !== false;
    settings.doublets    = cfg.doublets !== false;

    if (!cfg.enabled || isBlockedDomain(cfg)) {
      if (IS_TOP_FRAME) debug("Deaktiviert oder geblockt:", location.hostname);
      reportStatus();
      return;
    }

    start();
    reportStatus();
  }).catch(() => {
    // Fallback: starten ohne Config
    start();
    reportStatus();
  });
})();
