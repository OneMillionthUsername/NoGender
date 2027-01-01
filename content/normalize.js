// SPDX-License-Identifier: GPL-3.0-or-later
// Einstieg in die Umwandlung eines Textes – ohne DOM, deshalb unter Node testbar.
(() => {
  "use strict";

  const {
    settings, hasGenderCandidate, stripInvisibleInCandidates, applyPatterns, hasDoubletCandidate,
    collapseDoublets,
  } = globalThis.NOGENDER;

  function normalizeGenderedText(text, participles = settings.participles, doublets = settings.doublets) {
    if (!text) return text;
    const prepared = stripInvisibleInCandidates(text, doublets);
    const gendered = hasGenderCandidate(prepared);
    if (!gendered && !(doublets && hasDoubletCandidate(prepared))) return text;
    let out = gendered ? applyPatterns(prepared, participles) : prepared;
    // Doppelnennungen zuletzt: So zählen auch frisch aufgelöste Formen als zweites Glied
    // ("Lehrerinnen und Lehrende" → "Lehrerinnen und Lehrer" → "Lehrer").
    if (doublets && hasDoubletCandidate(out)) out = collapseDoublets(out);
    // Nichts ersetzt → exakt das Original zurückgeben (auch dessen unsichtbare Zeichen).
    return out === prepared ? text : out;
  }

  Object.assign(globalThis.NOGENDER, {
    normalizeGenderedText,
  });
})();
