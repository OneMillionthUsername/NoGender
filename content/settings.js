// SPDX-License-Identifier: GPL-3.0-or-later
// Gemeinsame Grundlage der Content-Scripts: Einstellungen, Seitenadresse, Debug-Ausgabe.
//
// Die Dateien in content/ teilen sich den Namensraum NOGENDER. Jede trägt ihre Funktionen
// dort ein; die Reihenfolge gibt manifest.json vor. Webseiten sehen ihn nicht.
(() => {
  "use strict";

  // Immer neu anlegen: Ein Element mit id="NOGENDER" auf der Seite wäre sonst unter diesem
  // Namen sichtbar.
  globalThis.NOGENDER = {};

  // Aktuelle Einstellungen; nogender.js setzt sie aus browser.storage.local.
  const settings = {
    participles: true,   // Partizip-Substantive (Studierende → Studenten) zurückbauen
    doublets: true,      // Doppelnennungen (Bürgerinnen und Bürger → Bürger) kürzen
    debug: false,        // Ersetzungen in der Konsole protokollieren
  };

  // Nur auf diesen Seiten werden Marker-Formen mit Leerzeichen ("Kund: innen", "Lehrer :innen")
  // aufgelöst – sonst sind es überwiegend Falschtreffer. Gilt auch für Subdomains.
  // Klammerformen ("Lehrer (innen)") und kompakte Formen gelten überall.
  const SPACED_MARKER_DOMAINS = ["example.org"];

  // Frames ohne eigene Adresse (about:srcdoc, about:blank – z. B. der Stellentext auf
  // karriere.at) haben keinen Hostnamen; für sie gilt die einbettende Seite. Solche
  // Frames teilen deren Origin, der Zugriff auf parent.location ist also erlaubt.
  function pageHostname() {
    let host = location.hostname;
    try {
      for (let w = typeof window !== "undefined" ? window : null; !host && w && w !== w.parent; ) {
        w = w.parent;
        host = w.location.hostname;
      }
    } catch {}
    return host || "";
  }

  function hostMatches(domains) {
    const host = pageHostname().replace(/^www\./, "");
    return domains.some(d => host === d || host.endsWith("." + d));
  }

  // Unter Node (Tests) fehlt `location` – dort gilt das Verhalten der gelisteten Seiten.
  const spacedMarkersAllowed =
    typeof location === "undefined" || hostMatches(SPACED_MARKER_DOMAINS);

  const debug = (...args) => {
    try {
      if (settings.debug) console.log("[NoGender]", ...args);
    } catch {}
  };

  Object.assign(globalThis.NOGENDER, {
    settings, SPACED_MARKER_DOMAINS, hostMatches, spacedMarkersAllowed, debug,
  });
})();
