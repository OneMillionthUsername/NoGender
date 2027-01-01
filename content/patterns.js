// SPDX-License-Identifier: GPL-3.0-or-later
// Erkennungsmuster für gegenderte Formen und ihre Anwendung auf einen Text.
//
//   replaceStem        Setzt Stamm und aufgelöste Form zusammen.
//   isMascContext      Prüft, ob ein maskulines/gegendertes Determinativ vor einer Singularform steht.
//   applyPatterns      Wendet alle Muster nacheinander auf einen Text an.
//
// ── ERKENNUNGS-MUSTER (Regex) ──────────────────────────────────────────────
//   MARKER / STEM      Bausteine: Trennzeichen ( : * · _ / … ) und Wortstamm.
//   reInnenWithMarker  Plural mit Marker: "Lehrer:innen", "Lehrer*innen"  → Stamm + Zeichen + "innen".
//   reInWithMarker     Singular mit Marker: "Ärzt:in"                      → Stamm + Zeichen + "in".
//   markerFormKind     Bewertet Leerzeichen/großes "I" an einer Marker-Form ("Termin: in Kürze"
//                      ist normales Deutsch, "Lehrer:innen" eindeutig Gendering).
//   reInnenParen /     Klammerform: "Lehrer(innen)" / "Bürger(in)".
//     reInParen
//   reBinnenIPlural /  Binnen-I (großes I mitten im Wort): "LehrerInnen" / "BürgerIn".
//     reBinnenISingular
//   reInSlashInnen     Slash-Form: "LehrerIn/Innen".
//   reInnenCompound    Gegendertes Kompositum: "Lehrer:innenzimmer" → "Lehrerzimmer".
//   reArticlePair      Artikel-/Pronomenpaare: "der*die" → "der", "sie/er" → "er".
//   reAdjNWithMarker / Adjektiv-/Pronomenendungen: "eine:n"→"einen", "ein:e"→"ein",
//     reAdjEWithMarker   "jede:r"→"jeder".
//     reAdjRWithMarker
//   reAdjErMWithMarker Dativ-Maskulinum: "jeder:m" → "jedem".
//   reGenderInfo       Stellenanzeigen-Kürzel "(m/w/d)" → wird entfernt.
//   reIndefinitePronoun "mensch"/"frau" als Ersatz für "man" → "man".
//   rePseudoFem        Pseudo-Feminina ohne Marker: "Mitgliedin(nen)" → "Mitglied"/"Mitglieder".
//   rePseudoFemArt     Artikel-Kongruenz davor: "Die Mitgliedin" → "Das Mitglied".
//   reParticiple       Substantivierte Partizipien: "Studierende" → "Studenten" (Allowlist).
//   reArtSingularNom   Artikel-Kongruenz am Satzanfang: "Die Kolleg:in" → "Der Kollege".
//   reStandalone*Marker Ein Marker, der allein in einem Textknoten steht (für über
//                      mehrere HTML-Tags verteilte Formen).
//   hasGenderCandidate Vorfilter: billige notwendige Bedingungen aller Muster (vermeidet unnötige Arbeit).
(() => {
  "use strict";

  const {
    spacedMarkersAllowed, personEntry, isPersonWord, LEXICON, PSEUDO_FEM, PARTICIPLE,
    preserveCase, resolveForm, toDativPlural, FEM_TO_MASC_NOM, FEM_TO_NEUT_NOM, NOUN_DETERMINERS,
    isDativContext, precedingToken, MASC_DETERMINERS, leadDeterminer, resolveParticiple,
    splitCompound, isLikelyPersonStem,
  } = globalThis.NOGENDER;

  // ─────────────────────────────────────────────────────────────
  // REGEX-MUSTER
  // ─────────────────────────────────────────────────────────────

  // Bindestrich wird bewusst NICHT als Gender-Marker unterstützt:
  // Er ist als Gendering-Form extrem selten, kollidiert aber häufig mit normalen
  // deutschen Komposita (Standard-installationen), CLI-Flags (tail -n), URLs und Code.
  // Neben den gängigen Zeichen auch typografische Varianten (∗ ⁎ ꞉ ∶) und die übrigen
  // Unicode-Zeichen, die "Asterisk" heißen – sie ließen sich sonst zur Umgehung in den Text
  // kopieren ("Lehrer✱innen"). Zeichen jenseits von U+FFFF brauchen das `u`-Flag, das alle
  // Muster mit MARKER tragen.
  const ASTERISKS =
    "*∗⁎⁑⁂⊛⧆⩮꙳﹡＊✢✣✤✥✱✲✳✺✻✼✽❃❉❊❋" +
    "\\u{1F7AF}-\\u{1F7BF}";          // 🞯 … 🞿 (fünf-, sechs- und achtstrahlig)
  const COMBINING_ASTERISKS = "\\u0359|\\u20F0";   // unter bzw. über dem letzten Buchstaben
  // Dahinter kann ein Darstellungszeichen für Text/Emoji stehen ("✳️") und das
  // Tastenfeld-Zeichen U+20E3 ("*️⃣").
  const MARKER = "(?:[:·•‧∙⋅⋆_/꞉∶" + ASTERISKS + "](?:\\uFE0E|\\uFE0F)?\\u20E3?|" +
    COMBINING_ASTERISKS + ")";
  // Der Stamm beginnt am Wortanfang. Das ändert keine Treffer, erspart der Regex-Engine
  // aber, es an jeder Position mitten im Wort erneut zu versuchen (≈ Faktor 3).
  const STEM   = "(?<![\\p{L}])([\\p{L}]{2,})";
  const WORD_START = "(?<![\\p{L}\\p{N}_])";
  const WORD_END   = "(?![\\p{L}\\p{N}_\\/])";

  // `(?<!\s)`: nur am Anfang einer Leerraumfolge ansetzen. Sonst beginnt die Suche an jedem
  // Leerzeichen neu – quadratische Laufzeit bei langen Folgen.
  const reGenderInfo = new RegExp(
    "(?<!\\s)\\s*[(\\[]\\s*(?:" +
      "(?:m|w|d|f|x|div|divers)\\s*(?:[\\/|]\\s*(?:m|w|d|f|x|div|divers)\\s*)+" +
      "|all genders|alle geschlechter|gn\\*?" +
    ")\\s*[)\\]]",
    "giu"
  );
  // Lookahead schließt neben Buchstaben auch `/` und `_` aus, damit URLs wie
  // "foo.de/in/impressum" und Slugs wie "foo_in_bar" nicht fälschlich als
  // Gendering gewertet werden. Leerraum vor/nach dem Marker und die Endung werden
  // gefangen, damit markerFormKind sie bewerten kann.
  // Eine schließende Klammer gehört nur dann zur Form, wenn direkt vor dem Marker eine
  // öffnende steht ("Lehrer(:in)") – sonst umschließt sie den Ausdruck und bleibt stehen
  // ("(Ansprechpartner:in)" → "(Ansprechpartner)", nicht "(Ansprechpartner").
  // Gruppen: 1 Stamm, 2 Leerraum davor, 3 Marker, 4 Leerraum danach, 5 Endung.
  const closeBracket = ending => "(?:(?<=[(\\[]" + MARKER + "\\s?-?" + ending + ")[)\\]])?";
  const reInnenWithMarker       = new RegExp(STEM + "(\\s*)(?:\\(|\\[)?(" + MARKER + ")(\\s?)(?:-)?(innen)" + closeBracket("innen") + "(?![\\p{L}\\/_])", "giu");
  const reInWithMarker          = new RegExp(STEM + "(\\s*)(?:\\(|\\[)?(" + MARKER + ")(\\s?)(?:-)?(in)"    + closeBracket("in")    + "(?![\\p{L}\\/_])", "giu");
  const reInnenParen            = new RegExp(STEM + "(\\s*)\\((innen)\\)", "giu");
  const reInParen               = new RegExp(STEM + "(\\s*)\\((in)\\)",    "giu");
  // Binnen-I ("LehrerInnen" → "Lehrer", "BürgerIn" → "Bürger"). Der Stamm darf
  // beliebig anfangen (auch großgeschrieben – das ist der Normalfall bei deutschen
  // Substantiven). Statt `\b` (ASCII-basiert, scheitert an Umlauten am Wortrand)
  // begrenzen Unicode-Lookbehind/Lookahead auf echte Wortgrenzen. Das große "I"
  // in "Innen"/"In" bleibt das case-sensitive Erkennungssignal; deshalb KEIN
  // `i`-Flag. Die Auflösung ist zusätzlich durch isLikelyPersonStem abgesichert.
  const reBinnenIPlural         = new RegExp("(?<![\\p{L}])(\\p{L}[\\p{L}]*)Innen(?![\\p{L}\\/_])", "gu");
  const reBinnenISingular       = new RegExp("(?<![\\p{L}])(\\p{L}[\\p{L}]*)In(?![\\p{L}\\/_])",    "gu");
  // "LehrerIn/Innen". Das große "I" vor dem Slash ist Pflicht: "Lehrerin/innen" ist die
  // natürliche Femininform (Lehrerin/Lehrerinnen) und bleibt stehen.
  const reInSlashInnen          = new RegExp(STEM + "In\\/[Ii]nnen(?![\\p{L}])", "gu");
  // Adjektiv-/Pronomenendungen. Nur kompakt geschrieben (ohne Leerzeichen am Marker) –
  // sonst träfe es Doppelpunkt-Aufzählungen und Formeln ("Beispiel: n = 5",
  // "2 * pi * r", "Meter: m"). Bei -n/-r endet der Stamm auf -e (jede:r, eine:n).
  const reAdjNWithMarker        = new RegExp(WORD_START + "(\\p{L}+e)"   + MARKER + "n" + WORD_END, "gu");
  const reAdjEWithMarker        = new RegExp(WORD_START + "(\\p{L}{2,})" + MARKER + "e" + WORD_END, "gu");
  const reAdjRWithMarker        = new RegExp(WORD_START + "(\\p{L}+e)"   + MARKER + "r" + WORD_END, "gu");
  // Dativ-Maskulinum: "jeder:m" → "jedem", "dieser:m" → "diesem", "der:m" → "dem".
  // Anders als die :r/:n/:e-Muster wird hier nicht angehängt, sondern die
  // Endung -er durch -em ersetzt (sonst käme "jederm" raus). Stamm-Minimum
  // ist bewusst 1 Buchstabe, damit auch "der:m" greift.
  const reAdjErMWithMarker      = new RegExp(WORD_START + "(\\p{L}+)er"  + MARKER + "m" + WORD_END, "gu");
  // Gegendertes Kompositum ("Lehrer*innenzimmer"). Immer kompakt geschrieben; mit
  // Leerzeichen wäre "Politik · Innenpolitik" oder "Bauer: Innenpolitisch …" ein Treffer.
  const reInnenCompound         = new RegExp(STEM + "(?:\\(|\\[)?" + MARKER + "(?:-)?(innen)([\\p{Ll}][\\p{L}]*)", "giu");
  const reStandaloneInMarker    = new RegExp("^\\s*(?:\\(|\\[)?" + MARKER + "\\s*(?:-)?\\s*in(?:\\)|\\])?\\s*$",    "iu");
  const reStandaloneInnenMarker = new RegExp("^\\s*(?:\\(|\\[)?" + MARKER + "\\s*(?:-)?\\s*innen(?:\\)|\\])?\\s*$", "iu");
  // Ein Wort mit Marker im Inneren ("jede:r", "der*die") – für isMascContext.
  const reGenderedToken         = new RegExp("^\\p{L}+" + MARKER + "\\p{L}+$", "u");

  // Verlangt der linke Kontext das Maskulinum? Ja nach maskulinem Determinativ ("ein",
  // "jeden" …) und nach einem gegenderten Determinativ/Adjektiv ("jede:r", "der*die",
  // "gute:r") – geprüft, BEVOR diese selbst aufgelöst werden.
  function isMascContext(text, offset) {
    const tok = precedingToken(text, offset);
    return reGenderedToken.test(tok) || MASC_DETERMINERS.has(tok.toLowerCase());
  }

  // Artikel-/Pronomenpaare → Maskulinum ("der*die Nutzer*in" → "der Nutzer"). Nur
  // kompakt und als ganzes Wort: "der/die/das" (Aufzählung in Grammatiktexten) bleibt,
  // weil nach "die" ein weiterer Slash folgt.
  const PAIR_TO_MASC = new Map([
    ["der|die","der"],["die|der","der"],["den|die","den"],["die|den","den"],
    ["dem|der","dem"],["der|dem","dem"],["des|der","des"],["der|des","des"],
    ["er|sie","er"],["sie|er","er"],["ihn|sie","ihn"],["sie|ihn","ihn"],
    ["ihm|ihr","ihm"],["ihr|ihm","ihm"],["sein|ihr","sein"],["ihr|sein","sein"],
    ["seine|ihre","seine"],["ihre|seine","seine"],["seinen|ihren","seinen"],
    ["ihren|seinen","seinen"],["seinem|ihrem","seinem"],["ihrem|seinem","seinem"],
  ]);
  const PAIR_WORDS = [...new Set([...PAIR_TO_MASC.keys()].flatMap(k => k.split("|")))]
    .sort((a, b) => b.length - a.length).join("|");
  const reArticlePair = new RegExp(
    WORD_START + "(" + PAIR_WORDS + ")" + MARKER + "(" + PAIR_WORDS + ")" + WORD_END, "giu"
  );

  // Indefinitpronomen-Reversion: "mensch"/"frau" als entgendertes Ersatzwort
  // für "man" (z. B. "könnte mensch sagen") werden zu "man" zurückgeführt.
  // BEWUSST case-sensitiv und nur kleingeschrieben: Das großgeschriebene
  // Substantiv "Mensch"/"Frau" sowie "Menschen"/"Frauen" bleiben unangetastet.
  // Satzanfänge (großgeschrieben) werden nicht erfasst, um den Substantiv-
  // Sinn nicht zu zerstören. Nach einem Determinativ ("jeder mensch", "meine frau")
  // ist es in klein geschriebenen Texten ebenfalls das Substantiv (NOUN_DETERMINERS).
  const reIndefinitePronoun     = /\b(?:mensch|frau)\b/g;
  // Pseudo-Feminina (kein Marker): "Mitgliedin"/"Mitgliedinnen" – auch als Kompositum-KOPF
  // ("Vereinsmitgliedin" → "Vereinsmitglied", "Pflegefachkräftin" → "Pflegefachkraft"). Da
  // kein echtes deutsches Wort auf "…mitgliedin", "…fachkräftin" usw. endet, ist der
  // optionale Präfix (`\p{L}*?`, kürzestmöglich) falsch-treffer-frei. Längere Schlüssel
  // zuerst. Das optionale "nen" markiert den Plural. Der Lookahead `(?![\p{L}])` verlangt
  // das Pseudo-Femininum am Wortende – ein Vorkommen MITTEN im Wort
  // ("Mitgliedinnenversammlung") bleibt damit bewusst unangetastet. Unicode-Wortgrenzen.
  const PSEUDO_FEM_ALT = [...PSEUDO_FEM.keys()].sort((a, b) => b.length - a.length).join("|");
  const rePseudoFem = new RegExp(
    "(?<![\\p{L}])(\\p{L}*?)(" + PSEUDO_FEM_ALT + ")(nen)?(?![\\p{L}])",
    "giu"
  );
  // Artikel-Kongruenz für Pseudo-Feminina im Singular, analog zu reArtSingularNom:
  // großgeschriebenes feminines Determinativ direkt vor einem Pseudo-Femininum
  // ("Die Mitgliedin" → "Das Mitglied", "Die Vereinsmitgliedin" → "Das Vereinsmitglied").
  // Schreibt nur das Determinativ um; das Wort selbst bleibt für rePseudoFem stehen.
  // `(?![\p{L}])` schließt den Plural (…innen) aus.
  const rePseudoFemArt = new RegExp(
    "(?<![\\p{L}])(" + [...FEM_TO_MASC_NOM.keys()].sort((a, b) => b.length - a.length).join("|") +
    ")(\\s+)(\\p{L}*?)(" + PSEUDO_FEM_ALT + ")(?![\\p{L}])",
    "giu"
  );
  // Substantivierte Partizipien: optionaler Präfix (Kompositum, "Lehramts-studierende"),
  // Partizip-Stamm aus der Allowlist, Adjektivendung. "en" vor "e", damit "studierenden"
  // korrekt als Stamm+"en" greift. Der Lookahead `(?![\p{L}])` verlangt das Wortende
  // (so bleibt "Studierendenwerk" o. Ä. unangetastet). Die Groß-/Kleinschreibung
  // (Substantiv vs. attributives Adjektiv) prüft erst der Callback.
  const PART_ALT = [...PARTICIPLE.keys()].sort((a, b) => b.length - a.length).join("|");
  const reParticiple = new RegExp(
    "(?<![\\p{L}])(\\p{L}*?)(" + PART_ALT + ")(en|e|er|em|es)(?![\\p{L}])",
    "giu"
  );
  // Singular-Artikel-Kongruenz: großgeschriebenes feminines Determinativ direkt vor
  // einer gegenderten Singularform ("Die Kolleg:in"). Die Großschreibung dient als
  // Signal für einen Nominativ-Satzanfang; kleingeschrieben mitten im Satz ist
  // "die"/"eine" mehrdeutig (Nom./Akk.) und wird NICHT angetastet.
  const reArtSingularNom = new RegExp(
    "(?<![\\p{L}])(" + [...FEM_TO_MASC_NOM.keys()].join("|") + ")(\\s+)([\\p{L}]{2,})(\\s*)(?:\\(|\\[)?(" +
    MARKER + ")(\\s?)(?:-)?(in)" + closeBracket("in") + "(?![\\p{L}\\/_])",
    "giu"
  );

  const FALSE_POSITIVES = new Set([
    "heroin","heroine","protein","platine","marine","maschine","routine",
    "medizin","vitamin","kantine","benzin","origin","satin","burin",
    "cousin","raisin","sequin","goblin","penguin","kabine","disziplin",
  ]);

  // Vorfilter: billige NOTWENDIGE Bedingungen aller Muster oben – ein Buchstabe direkt
  // vor einem Marker + "in", ein Binnen-I, "(m/…", ein Pseudo-Femininum usw. Ohne
  // gierige Stämme und ohne Backtracking, deshalb schnell. Er darf zu viel melden, aber
  // nie zu wenig (Test "Vorfilter übersieht nichts"). Getrennt nach Groß-/Kleinschreibung:
  // Binnen-I und "mensch"/"frau" sind case-sensitiv, mit `i` träfe der Filter sonst
  // jedes "ein", "Berlin" oder "Frau".
  const reCandidateCI = new RegExp([
    "\\p{L}\\s*[(\\[]?" + MARKER + "\\s?-?in",           // Marker-Formen (inkl. Kompositum/Slash)
    "\\p{L}\\s*\\(in",                                     // Klammerformen
    "\\p{L}" + MARKER + "\\p{L}",                          // Adjektivendungen, Artikelpaare
    "[(\\[]\\s*(?:[mwdfx]\\s*[\\/|]|div|all|gn)",         // Genus-Kürzel
    "(?:" + PSEUDO_FEM_ALT + ")(?:nen)?(?![\\p{L}])",     // Pseudo-Feminina
    "(?:" + PART_ALT + ")(?:en|e|er|em|es)(?![\\p{L}])",  // Partizipien
  ].join("|"), "iu");
  const reCandidateCS = /\p{L}In(?:nen)?(?![\p{L}/_])|\b(?:mensch|frau)\b/u;

  function hasGenderCandidate(text) {
    return reCandidateCI.test(text) || reCandidateCS.test(text);
  }

  // ─────────────────────────────────────────────────────────────
  // NORMALISIERUNG
  // ─────────────────────────────────────────────────────────────

  function replaceStem(stem, isPlural, masc = false) {
    const lower = stem.toLowerCase();
    if (FALSE_POSITIVES.has(lower)) return stem;
    // Ein exakter Treffer geht vor die Zerlegung ("Mitarbeiter", nicht "Mit" + "arbeiter").
    const compound = LEXICON.has(lower) || personEntry(lower) ? null : splitCompound(stem);
    if (compound) {
      const resolved = resolveForm(compound.stem, isPlural, masc);
      // Der Stamm steht als zweiter Kompositateil mitten im Wort und muss
      // kleingeschrieben werden – sonst entstünde "BeNutzer", "SozialArbeiter".
      // Nur in durchgängig großgeschriebenen Wörtern bleibt er groß ("SOZIALARBEITER").
      const upper = compound.prefix === compound.prefix.toUpperCase() &&
                    compound.prefix !== compound.prefix.toLowerCase();
      const joined = !resolved ? resolved
        : upper ? resolved.toUpperCase()
        : resolved[0].toLowerCase() + resolved.slice(1);
      return compound.prefix + joined;
    }
    return resolveForm(stem, isPlural, masc);
  }

  // Bewertet eine Marker-Form anhand von Marker, Leerraum am Marker (`gap`) und Endung:
  //   "trusted" – eindeutig Gendering: kompakt ("Lehrer:innen", "Nutzer*Innen").
  //   "person"  – nur bei Personenbezeichnung: großes "I" nach "/" (dort beginnt oft ein
  //               neues Wort: "Außen/Innen", "Amoralismus/In|tellekt" über Textknoten
  //               verteilt) und ":In" vor einem Wort (fehlendes Leerzeichen: "Hinweis:In diesem").
  //   "strict"  – mit Leerzeichen ("Mieter: innen", aber auch "Farbe: innen weiß",
  //               "Lautsprecher: innen"): nur bei sicher belegter Person.
  //   "no"      – normales Deutsch: Leerzeichen + großes "I" (Satzanfang nach Doppelpunkt),
  //               Singular mit Leerzeichen vor einem weiteren Wort ("Termin: in Kürze")
  //               oder "innen und außen". Außerhalb von SPACED_MARKER_DOMAINS jede
  //               Marker-Form mit Leerzeichen (Klammerformen ausgenommen).
  // Durchgängig großgeschriebene Endungen ("MITARBEITER:INNEN") zählen als klein.
  function markerFormKind(marker, gap, suffix, singular, rest) {
    const capital = suffix[0] === "I" && /[a-z]/.test(suffix);
    const beforeWord = /^\s+\p{L}/u.test(rest);
    if (gap !== "") {
      if (!spacedMarkersAllowed && marker !== "(") return "no";
      if (capital || (singular && beforeWord)) return "no";
      if (!singular && /^\s*(?:und|oder|sowie|wie|&|\/|,)?\s*außen/iu.test(rest)) return "no";
      return "strict";
    }
    if (!capital) return "trusted";
    if (marker === "/" || (singular && beforeWord && /[:∶꞉]/.test(marker))) return "person";
    return "trusted";
  }

  // Stämme, die auf der Seite kompakt gegendert vorkommen ("Maurer:innen"). Sie gelten
  // auch in den mehrdeutigen Schreibweisen als Person – Texte mischen oft "Maurer:innen"
  // und "Maurer: innen". Gefüllt von der DOM-Verarbeitung (Vorab-Scan + jeder Block).
  const pageStems = new Set();

  // Belege sind kompakte Formen und Leerzeichen-Formen mit sicher belegter Person
  // ("Kund: innen" – Lexikon). Beide zeigen zugleich: Dieser Text gendert.
  function collectConfirmedStems(text, into) {
    const scan = (re, singular) => {
      for (const m of text.matchAll(re)) {
        if (/in$/i.test(m[1])) continue;
        const kind = markerFormKind(m[3], m[2] + m[4], m[5], singular, text.slice(m.index + m[0].length));
        if (kind === "trusted" || (kind === "strict" && isKnownPerson(m[1], false))) {
          into.add(m[1].toLowerCase());
        }
      }
    };
    scan(reInnenWithMarker, false);
    scan(reInWithMarker, true);
    return into;
  }

  // `confirmed`: Belege aus dem aktuellen Text (s. applyPatterns).
  function isConfirmedStem(stem, confirmed) {
    const lower = stem.toLowerCase();
    return confirmed.has(lower) || pageStems.has(lower);
  }

  // Gendert der Text bzw. die Seite nachweislich (mindestens ein Beleg)?
  function isGenderingContext(confirmed) {
    return confirmed.size > 0 || pageStems.size > 0;
  }

  // Strenger als isLikelyPersonStem: Ein Kompositum mit Personen-Kopf zählt nur, wenn der
  // Kopf allein kein Wort ist ("Privatkund" kann nur von "Privatkund:innen" stammen) oder
  // wenn der Kontext nachweislich gendert (`gendering`). Sonst könnte es ein Gerät sein:
  // "Lautsprecher" endet auf das eigenständige Wort "sprecher".
  function isKnownPerson(stem, gendering) {
    if (isPersonWord(stem)) return true;
    const compound = splitCompound(stem);
    return !!compound && (gendering || isBoundStem(compound.stem));
  }

  // Gegenderter Stamm, der allein kein Wort ist: "kund" (Kunde), "ärzt" (Arzt), "förder".
  function isBoundStem(key) {
    return LEXICON.get(key).sg.toLowerCase() !== key;
  }

  function markerFormOk(stem, marker, gap, suffix, singular, rest, confirmed) {
    switch (markerFormKind(marker, gap, suffix, singular, rest)) {
      case "trusted": return true;
      case "person":  return isLikelyPersonStem(stem) || isConfirmedStem(stem, confirmed);
      case "strict":  return isKnownPerson(stem, isGenderingContext(confirmed)) ||
                             isConfirmedStem(stem, confirmed);
      default:        return false;
    }
  }

  // Unsichtbare Zeichen – weiches Trennzeichen (U+00AD, &shy;) und Nullbreiten-Zeichen
  // (U+200B–U+200D) – verstecken Gendering vor den Mustern ("Lehrer&shy;:innen"). Sie
  // werden nur aus Wörtern entfernt, die danach gegendert aussehen – sonst gingen
  // Silbentrennung und Emoji-Sequenzen (z. B. 👩‍💻 = 👩 + U+200D + 💻) im übrigen Text verloren.
  const INVISIBLE        = "[" + String.fromCharCode(0x00AD, 0x200B, 0x200C, 0x200D) + "]";
  const reInvisible      = new RegExp(INVISIBLE);
  const reInvisibleAll   = new RegExp(INVISIBLE, "g");
  const reInvisibleToken = new RegExp("\\S*" + INVISIBLE + "\\S*", "gu");
  const reFemTokenEnd    = /\p{L}{3}in(?:nen)?(?![\p{L}])/u;   // "Bürger&shy;innen" (Doppelnennung)

  function stripInvisibleInCandidates(text, doublets = false) {
    if (!reInvisible.test(text)) return text;
    return text.replace(reInvisibleToken, token => {
      const clean = token.replace(reInvisibleAll, "");
      return hasGenderCandidate(clean) || (doublets && reFemTokenEnd.test(clean)) ? clean : token;
    });
  }

  function applyPatterns(text, participles) {
    let out = text;
    const R = (re, fn) => { re.lastIndex = 0; out = out.replace(re, fn); };

    // Plural-Form auflösen und – falls der Satzkontext eindeutig Dativ verlangt –
    // in den Dativ Plural setzen. `str`/`off` kommen aus dem replace-Callback.
    const plural = (stem, off, str) =>
      isDativContext(str, off) ? toDativPlural(replaceStem(stem, true)) : replaceStem(stem, true);
    const singular = (stem, off, str) => replaceStem(stem, false, isMascContext(str, off));

    // Kompakt gegenderte Stämme dieses Textes belegen dieselben Stämme in mehrdeutiger
    // Schreibweise – unabhängig von der Reihenfolge ("Maurer: innen … Maurer:innen").
    const confirmed = collectConfirmedStems(text, new Set());
    const isPerson = stem => isLikelyPersonStem(stem) || isConfirmedStem(stem, confirmed);
    const formOk = (m, stem, marker, gap, suffix, singularForm, off, str) =>
      markerFormOk(stem, marker, gap, suffix, singularForm, str.slice(off + m.length), confirmed);

    R(reGenderInfo,      ()            => "");
    R(reIndefinitePronoun, (m, off, str) =>
      NOUN_DETERMINERS.has(precedingToken(str, off).toLowerCase()) ? m : "man");
    // Artikel-Kongruenz VOR dem Wort-Rückbau, damit das Pseudo-Femininum hier noch steht.
    // Nur großgeschriebenes Determinativ (eindeutiger Nominativ-Satzanfang); kleingeschrieben
    // mitten im Satz ist "die"/"eine" mehrdeutig und bleibt unangetastet. Feminine Grundwörter
    // (Fachkraft) behalten ihren Artikel.
    R(rePseudoFemArt, (m, det, ws, prefix, word) => {
      if (det[0] === det[0].toLowerCase()) return m;       // nur großgeschrieben
      const entry = PSEUDO_FEM.get(word.toLowerCase());
      if (!entry || entry.g === "f") return m;
      const map = entry.g === "n" ? FEM_TO_NEUT_NOM : FEM_TO_MASC_NOM;
      const adj = map.get(det.toLowerCase());
      return adj ? preserveCase(det, adj) + ws + prefix + word : m;
    });
    // Pseudo-Feminina zurückbauen: "Mitgliedin"→"Mitglied", "Mitgliedinnen"→"Mitglieder",
    // als Kompositum-Kopf "Vereinsmitgliedin"→"Vereinsmitglied" (Präfix behält Schreibung,
    // Grundwort klein). Dativ Plural beachten: "mit den Mitgliedinnen"→"mit den Mitgliedern".
    R(rePseudoFem, (m, prefix, word, nen, off, str) => {
      const entry = PSEUDO_FEM.get(word.toLowerCase());
      if (!entry) return m;
      let form = nen ? entry.pl : entry.sg;
      if (nen && isDativContext(str, off)) form = toDativPlural(form);
      return prefix
        ? prefix + form[0].toLowerCase() + form.slice(1)
        : preserveCase(word, form);
    });
    R(reInSlashInnen,    (_, stem, off, str) => plural(stem, off, str));
    R(reBinnenIPlural,   (m, stem, off, str) => isPerson(stem) ? plural(stem, off, str) : m);
    R(reBinnenISingular, (m, stem, off, str) => isPerson(stem) ? singular(stem, off, str) : m);
    R(reInnenCompound,   (m, stem, _innen, suffix) => {
      if (!isPerson(stem)) return m;
      return replaceStem(stem, true) + suffix;
    });
    // "Lehrerin/innen" ist die natürliche Femininform (Lehrerin/Lehrerinnen) – stehen lassen.
    R(reInnenWithMarker, (m, stem, gap1, marker, gap2, suffix, off, str) =>
      !/in$/i.test(stem) && formOk(m, stem, marker, gap1 + gap2, suffix, false, off, str)
        ? plural(stem, off, str) : m);
    // Artikel-Kongruenz VOR reInWithMarker, damit das "…:in" hier noch vorhanden ist.
    R(reArtSingularNom, (m, det, ws, stem, gap1, marker, gap2, suffix, off, str) => {
      if (det[0] === det[0].toLowerCase()) return m;   // nur großgeschrieben (Satzanfang)
      if (!formOk(m, stem, marker, gap1 + gap2, suffix, true, off, str)) return m;
      if (!isPerson(stem)) return m;
      const noun = replaceStem(stem, false);
      if (/in$/i.test(noun)) return m;                 // aufgelöst feminin (Ärztin) → Artikel feminin lassen
      const masc = FEM_TO_MASC_NOM.get(det.toLowerCase());
      return masc ? preserveCase(det, masc) + ws + noun : m;
    });
    // Singularformen VOR den Adjektiv-/Artikelmustern: So sieht isMascContext noch das
    // gegenderte Determinativ ("jede:r Ärzt:in" → "jede:r Arzt" → "jeder Arzt").
    R(reInWithMarker, (m, stem, gap1, marker, gap2, suffix, off, str) =>
      formOk(m, stem, marker, gap1 + gap2, suffix, true, off, str)
        ? singular(stem, off, str) : m);
    R(reInnenParen, (m, stem, gap, suffix, off, str) =>
      formOk(m, stem, "(", gap, suffix, false, off, str)
        ? plural(stem, off, str) : m);
    R(reInParen, (m, stem, gap, suffix, off, str) =>
      formOk(m, stem, "(", gap, suffix, true, off, str)
        ? singular(stem, off, str) : m);
    R(reArticlePair, (m, first, second) => {
      const masc = PAIR_TO_MASC.get(first.toLowerCase() + "|" + second.toLowerCase());
      return masc ? preserveCase(first, masc) : m;
    });
    R(reAdjNWithMarker,  (_, stem)     => stem + "n");
    R(reAdjEWithMarker,  (_, stem)     => stem);
    R(reAdjRWithMarker,  (_, stem)     => stem + "r");
    R(reAdjErMWithMarker,(_, stem)     => stem + "em");

    // Substantivierte Partizipien (optional zuschaltbar). Nur großgeschrieben =
    // Substantiv ("die Studierenden"); kleingeschrieben ist es ein attributives
    // Adjektiv ("studierende Jugend") und bleibt unangetastet.
    if (participles) {
      R(reParticiple, (m, prefix, word, ending, off, str) => {
        const first = (prefix || word)[0];
        if (first.toLowerCase() === first && first.toUpperCase() !== first) return m; // klein → Adjektiv
        const entry = PARTICIPLE.get(word.toLowerCase());
        if (!entry) return m;
        const lead = leadDeterminer(str, off);
        const resolved = resolveParticiple(lead, ending.toLowerCase(), prefix, entry, off, str);
        return resolved == null ? m : preserveCase(prefix || word, resolved);
      });
    }

    return out;
  }

  // Typische Endungen von Personenbezeichnungen (Beleg für Doppelnennungen im Singular).
  const PERSON_ENDING = /(?:er|ern|el|ist|ent|ant|at|et|ot|ut|or|eur|ier|ar|är|ling|graf|graph|soph|nom|arch|log|gog)$/i;

  Object.assign(globalThis.NOGENDER, {
    reStandaloneInMarker, reStandaloneInnenMarker, reGenderedToken, FALSE_POSITIVES,
    hasGenderCandidate, replaceStem, pageStems, collectConfirmedStems,
    stripInvisibleInCandidates, applyPatterns, PERSON_ENDING,
  });
})();
