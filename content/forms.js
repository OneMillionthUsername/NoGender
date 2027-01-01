// SPDX-License-Identifier: GPL-3.0-or-later
// Löst Wortstämme in natürliche Formen auf (Plural, Kasus, Komposita, Partizipien).
//
//   resolveParticiple  Bestimmt Numerus/Genus aus Determinativ + Endung (konservativ, nur Nominativ-Sg.).
//   resolveForm        Wählt die Form: erst LEXICON, dann person-words.js, dann regelbasiert.
//   toPlural /         Regelbasierte Plural-/Singularbildung als Fallback.
//     toSingular
//   toDativPlural      Bildet den Dativ Plural ("Lehrer" → "Lehrern").
//   preserveCase       Überträgt die Groß-/Kleinschreibung des Originals auf das Ergebnis.
//   splitCompound      Zerlegt Komposita ("Sozialarbeiter" → "Sozial" + "arbeiter").
//   isLikelyPersonStem Prüft, ob ein Stamm eine Personenbezeichnung ist (schützt vor Fehlgriffen).
//   isDativContext     Prüft den linken Kontext auf eindeutige Dativ-Auslöser ("mit"/"nach"/"den" …).
(() => {
  "use strict";

  const {
    personEntry, isPersonWord, LEXICON,
  } = globalThis.NOGENDER;

  // ─────────────────────────────────────────────────────────────
  // GROSS-/KLEINSCHREIBUNG
  // ─────────────────────────────────────────────────────────────

  function preserveCase(source, replacement) {
    if (!source || !replacement) return replacement || "";
    const isAllUpper =
      source === source.toUpperCase() && source !== source.toLowerCase();
    const isCapitalized =
      source[0] === source[0].toUpperCase() &&
      source.slice(1) === source.slice(1).toLowerCase();
    if (isAllUpper) return replacement.toUpperCase();
    if (isCapitalized) return replacement[0].toUpperCase() + replacement.slice(1);
    return replacement;
  }

  // ─────────────────────────────────────────────────────────────
  // FORMEN-AUFLÖSUNG
  // ─────────────────────────────────────────────────────────────

  function resolveForm(stem, isPlural, masc = false) {
    // Das kuratierte LEXICON ist maßgeblich und hat Vorrang vor person-words.js.
    const entry = LEXICON.get(stem.toLowerCase()) ?? personEntry(stem);
    if (entry) {
      const form = isPlural ? entry.pl : (masc && entry.m) || entry.sg;
      return preserveCase(stem, form);
    }
    // Regelbasierter Fallback
    return isPlural ? toPlural(stem) : toSingular(stem);
  }

  function toPlural(stem) {
    // Endungen mit -e-Plural (Akteure, Offiziere, Notare, Aktionäre, Prüflinge) – vor der
    // -er-Regel, weil "-ier"/"-eur" sonst als "-er" gälten bzw. "-euren" entstünde.
    if (/(?:eur|ier|ar|är|ling)$/i.test(stem)) return stem + "e";
    // Schwach deklinierte Fremdwörter (Fotografen, Philosophen, Ökonomen, Oligarchen,
    // Theologen, Pädagogen, Katholiken).
    if (/(?:graf|graph|soph|nom|arch|log|gog|ik)$/i.test(stem)) return stem + "en";
    // "-ern" ist schon Dativ Plural ("von Politikern/innen", "mit Lehrern/innen") bzw. Plural
    // ("Bauern/innen") – kein weiteres "-en" anhängen.
    if (/(er|ern|el|en|chen|lein)$/i.test(stem)) return stem;
    if (/e$/i.test(stem)) return stem + "n";
    if (/[tdnrsl]$/i.test(stem)) return stem + "en";
    return stem;
  }

  // Singular aus dem Stamm: Nur bei -loge/-goge fehlt dem Stamm das End-e sicher
  // ("Theolog:in" → "Theologe"); andere -e-Wörter stehen im LEXICON (Kunde, Experte).
  function toSingular(stem) {
    return /(?:log|gog)$/i.test(stem) ? stem + "e" : stem;
  }

  // Dativ Plural: regelhaft ein -n an den Nominativ Plural, außer er endet schon
  // auf -n oder -s ("Lehrer"→"Lehrern", "Förderer"→"Förderern", "Frauen"→"Frauen",
  // "Autos"→"Autos").
  function toDativPlural(nominativPlural) {
    return /[ns]$/i.test(nominativPlural) ? nominativPlural : nominativPlural + "n";
  }

  // Feminine Nominativ-Determinative → Maskulinum (für die Singular-Artikel-Kongruenz,
  // z. B. "Die Kolleg:in" → "Der Kollege"). Im Nominativ Singular ändert sich die
  // Nomen-Endung nicht, daher genügt das Umschreiben des Determinativs.
  const FEM_TO_MASC_NOM = new Map([
    ["die","der"],["eine","ein"],["keine","kein"],["irgendeine","irgendein"],
    ["meine","mein"],["deine","dein"],["seine","sein"],["ihre","ihr"],
    ["unsere","unser"],["eure","euer"],
    ["diese","dieser"],["jene","jener"],["jede","jeder"],["welche","welcher"],
    ["manche","mancher"],["solche","solcher"],["jegliche","jeglicher"],["sämtliche","sämtlicher"],
  ]);

  // Wie FEM_TO_MASC_NOM, aber → Neutrum (für Pseudo-Feminina mit neutralem Grundwort,
  // z. B. "Die Mitgliedin" → "Das Mitglied"). Nur Nominativ Singular.
  const FEM_TO_NEUT_NOM = new Map([
    ["die","das"],["eine","ein"],["keine","kein"],["irgendeine","irgendein"],
    ["meine","mein"],["deine","dein"],["seine","sein"],["ihre","ihr"],
    ["unsere","unser"],["eure","euer"],
    ["diese","dieses"],["jene","jenes"],["jede","jedes"],["welche","welches"],
    ["manche","manches"],["solche","solches"],["jegliche","jegliches"],["sämtliche","sämtliches"],
  ]);

  // Maskuline Determinative vor einer Singularform: Dann passt nur das Maskulinum
  // ("ein Ärzt:in" → "ein Arzt"). "der", "des", "eines" fehlen bewusst – "der" ist auch
  // feminin (Dativ/Genitiv: "mit der Ärzt:in"), die Genitive verlangten "-es".
  const MASC_DETERMINERS = new Set([
    "den","dem","ein","einen","einem","kein","keinen","keinem",
    "irgendein","irgendeinen","irgendeinem",
    "mein","meinen","meinem","dein","deinen","deinem","sein","seinen","seinem",
    "ihr","ihren","ihrem","unser","unseren","unserem","euer","euren","eurem",
    "jeder","jeden","jedem","dieser","diesen","diesem","jener","jenen","jenem",
    "welcher","welchen","welchem","mancher","manchen","manchem","solcher","solchen","solchem",
  ]);

  // Determinative/Präpositionen mit Artikel, nach denen "mensch"/"frau" ein Substantiv
  // ist ("jeder mensch", "meine frau") und NICHT das Pronomen "man".
  const NOUN_DETERMINERS = new Set([
    "der","die","das","den","dem","des","als","zum","zur","vom","beim","im","am",
  ]);
  for (const base of ["ein","kein","mein","dein","sein","ihr","unser","euer","eur",
                      "jed","dies","jen","welch","manch","solch","irgendein"]) {
    for (const ending of ["","e","en","em","es","er"]) NOUN_DETERMINERS.add(base + ending);
  }

  // Determinativ-Klassifikation für die adjektivische Deklination der Partizipien.
  // Numerus/Genus/Kasus lässt sich nur am vorangehenden Determinativ + der Endung
  // ablesen. Bewusst KONSERVATIV: nur Nominativ wird im Singular aufgelöst; oblique
  // Singularformen (dem/des/einem …) sind zu nomen-spezifisch (n-Deklination) und
  // bleiben unangetastet.
  const PART_FEM_SG  = new Set([  // + Endung -e  → feminines Nomen ("die Studierende")
    "die","eine","keine","diese","jede","welche","manche","solche","irgendeine",
    "jegliche","meine","deine","seine","ihre","unsere","eure",
  ]);
  const PART_MASC_SG = new Set([  // schwach (+ -e) bzw. stark (+ -er) → maskulines Nomen
    "der","dieser","jeder","welcher","mancher","solcher","jeglicher",
    "ein","kein","mein","dein","sein","unser","euer","irgendein",
  ]);
  const PART_SG_OBLIQUE = new Set([  // Dativ/Genitiv/Akk. Singular → unangetastet lassen
    "dem","des","einem","eines","keinem","keines","diesem","dieses","jedem","jedes",
    "meinem","meines","deinem","deines","seinem","seines","ihrem","ihres",
    "welchem","welches","manchem","solchem","jeglichem",
  ]);
  const PART_PLURAL = new Set([   // + -e/-en → Plural
    "die","alle","beide","viele","wenige","einige","etliche","mehrere","manche","solche",
    "keine","diese","jene","meine","deine","seine","ihre","unsere","eure","sämtliche",
    "den","denen","allen","beiden","vielen","wenigen","einigen","etlichen","mehreren",
    "manchen","solchen","keinen","diesen","jenen","meinen","deinen","seinen","ihren",
    "unseren","euren","sämtlichen","anderen",
  ]);
  // Funktionswörter (Präpositionen/Konjunktionen), nach denen ein artikelloser Plural
  // folgt ("für Studierende", "von Lehrenden", "Studierende und Lehrende").
  const PART_PLURAL_LEAD = new Set([
    "für","fuer","gegen","ohne","um","durch","wider","per","pro","bis",
    "mit","nach","bei","von","zu","aus","seit","ab","außer","ausser","gegenüber",
    "gegenueber","entgegen","gemäß","gemaess","nebst","samt","mitsamt","binnen",
    "und","oder","sowie","bzw","als","wie","sowohl","weder","noch",
  ]);

  // Eindeutig Dativ regierende Auslöser direkt vor einem Plural: unzweideutige
  // Dativ-Präpositionen sowie Dativ-Plural-Determinative (z. B. "den …:innen" –
  // der Akkusativ Plural wäre "die", also ist "den" + Plural eindeutig Dativ).
  // Wechselpräpositionen (in/an/auf …) fehlen bewusst – sie sind mehrdeutig.
  const DATIV_TRIGGERS = new Set([
    "nach","mit","bei","von","zu","aus","seit","ab","außer","ausser",
    "gegenüber","entgegen","gemäß","gemaess","nebst","samt","mitsamt","binnen",
    "den","denen","allen","vielen","beiden","diesen","jenen","manchen",
    "sämtlichen","saemtlichen","keinen","meinen","deinen","seinen","ihren",
    "unseren","euren","solchen","wenigen","mehreren","etlichen","einigen","anderen",
    // Mengennomen in der eindeutigen Dativ-Plural-Form ("mit Zehntausenden Teilnehmenden")
    "dutzenden","hunderten","tausenden","zehntausenden","hunderttausenden",
  ]);

  // Die Wörter vor `offset`, höchstens 200 Zeichen weit: Gebraucht werden nur die letzten
  // vier, und bei jedem Treffer den ganzen Text zu zerlegen wäre quadratisch.
  function tokensBefore(text, offset) {
    const from = Math.max(0, offset - 200);
    const tokens = text.slice(from, offset).split(/\s+/);
    if (from > 0) tokens.shift();                // womöglich angeschnittenes Wort
    return tokens;
  }

  // Konservative Kasus-Heuristik: Steht direkt vor der gegenderten Plural-Form
  // (höchstens durch Artikel/Adjektive getrennt) ein eindeutiger Dativ-Auslöser?
  // Großgeschriebene Wörter (vermutlich Nomen) und nachgestellte Klausel-Satzzeichen
  // beenden die Suche, damit ein Auslöser vor einem ANDEREN Nomen nicht übergreift.
  function isDativContext(text, offset) {
    const words = tokensBefore(text, offset);
    for (let i = words.length - 1, seen = 0; i >= 0 && seen < 4; i--) {
      const raw = words[i];
      if (!raw) continue;
      const core = raw.toLowerCase().replace(/[^a-zäöüß]/g, "");
      if (!core) continue;                       // reines Satzzeichen-Token
      seen++;
      if (DATIV_TRIGGERS.has(core)) return true; // Auslöser (auch "(mit" → "mit")
      if (/[.,;:!?…]$/.test(raw)) return false;  // Klausel-Ende davor
      if (/^\p{Lu}/u.test(raw)) return false;    // Großschreibung → vermutlich Nomen
    }
    return false;
  }

  // Das Wort direkt vor `offset` (nur durch Leerraum getrennt, ohne führende Klammern
  // oder Anführungszeichen), sonst "".
  function precedingToken(text, offset) {
    const token = text.slice(Math.max(0, offset - 40), offset).match(/(\S+)\s+$/u)?.[1] ?? "";
    return token.replace(/^[^\p{L}]+/u, "");
  }

  // Das für das Partizip maßgebliche Determinativ (kleingeschrieben). Sucht nach links
  // und überspringt dabei attributive Adjektive ("liebe", "junge"), damit Anreden wie
  // "Liebe Studierende" korrekt als Plural erkannt werden. Stoppt – analog zu
  // isDativContext – an Klausel-Satzzeichen und an großgeschriebenen Wörtern (vermutlich
  // Nomen), damit ein Determinativ NICHT über eine Phrasengrenze hinweg übergreift
  // ("Die Universität bildet Studierende aus" → "Die" gehört zu Universität, nicht zum
  // Partizip). Ein erkanntes Determinativ wird VOR dem Großschreibungs-Stopp geprüft,
  // damit großgeschriebene Determinative am Satzanfang ("Eine …") noch greifen.
  function leadDeterminer(text, offset) {
    const toks = tokensBefore(text, offset);
    for (let i = toks.length - 1, seen = 0; i >= 0 && seen < 4; i--) {
      const raw = toks[i];
      if (!raw) continue;
      const core = raw.toLowerCase().replace(/[^a-zäöüß]/g, "");
      if (!core) continue;
      seen++;
      if (PART_FEM_SG.has(core) || PART_MASC_SG.has(core) || PART_SG_OBLIQUE.has(core)
          || PART_PLURAL.has(core) || PART_PLURAL_LEAD.has(core)) return core;
      if (/[.,;:!?…]$/.test(raw)) return "";   // Klauselgrenze davor → artikellos
      if (/^\p{Lu}/u.test(raw)) return "";     // großgeschrieben → vermutlich Nomen davor
    }
    return "";
  }

  // Löst ein substantiviertes Partizip auf Basis von vorangehendem Determinativ (lead)
  // und Adjektivendung in die passende Nomenform auf. Gibt null zurück, wenn die
  // Konstellation mehrdeutig/außerhalb des Scopes ist (→ Original bleibt stehen).
  // Konservativ: Singular nur im Nominativ; oblique Singularformen bleiben unangetastet.
  function resolveParticiple(lead, ending, prefix, entry, off, str) {
    const attach = form => (prefix ? prefix + form[0].toLowerCase() + form.slice(1) : form);
    const plural = () =>
      attach(isDativContext(str, off) ? toDativPlural(entry.pl) : entry.pl);

    if (PART_SG_OBLIQUE.has(lead)) return null;          // dem/des/einem … → unangetastet

    if (ending === "er") {                               // starkes Mask. Nom. Sg. ("ein …er")
      if (lead === "" || PART_MASC_SG.has(lead)) return attach(entry.m);
      return null;
    }
    if (ending === "e") {
      if (PART_FEM_SG.has(lead))  return entry.f ? attach(entry.f) : null;  // "die Studierende"
      if (PART_MASC_SG.has(lead)) return attach(entry.m);                   // "der Studierende"
      if (lead === "" || PART_PLURAL.has(lead) || PART_PLURAL_LEAD.has(lead)) return plural();
      return null;
    }
    if (ending === "en") {                               // fast immer Plural ("die Studierenden")
      if (lead === "" || PART_PLURAL.has(lead) || PART_PLURAL_LEAD.has(lead)) return plural();
      return null;
    }
    return null;                                         // -em/-es → unangetastet
  }

  // ─────────────────────────────────────────────────────────────
  // KOMPOSITA
  // ─────────────────────────────────────────────────────────────

  const SORTED_STEMS = [...LEXICON]
    .filter(([, entry]) => !entry.exact)
    .map(([stem]) => stem)
    .sort((a, b) => b.length - a.length);

  function splitCompound(word) {
    const lower = word.toLowerCase();
    for (const stem of SORTED_STEMS) {
      if (lower.endsWith(stem) && lower.length > stem.length) {
        return { prefix: word.slice(0, word.length - stem.length), stem };
      }
    }
    return null;
  }

  // Personenbezeichnung? Belege: LEXICON, person-words.js oder ein LEXICON-Stamm als
  // Kompositum-Kopf. Ein beliebiges Substantiv genügt NICHT – sonst gälten "Termin",
  // "Farbe" oder "Check" als Person.
  function isLikelyPersonStem(stem) {
    return isPersonWord(stem) || !!splitCompound(stem);
  }

  Object.assign(globalThis.NOGENDER, {
    preserveCase, resolveForm, toPlural, toSingular, toDativPlural, FEM_TO_MASC_NOM,
    FEM_TO_NEUT_NOM, MASC_DETERMINERS, NOUN_DETERMINERS, PART_PLURAL_LEAD, isDativContext, precedingToken,
    leadDeterminer, resolveParticiple, splitCompound, isLikelyPersonStem,
  });
})();
