// SPDX-License-Identifier: GPL-3.0-or-later
// Tests für die mitgelieferten Personenwörter: Erzeugung aus Wiktionary-Seiten
// (tools/build-person-words.js), Inhalt von person-words.js und Nachschlagen.
const { test } = require("node:test");
const assert = require("node:assert/strict");

const { parsePage, personLines, fileContent } = require("../tools/build-person-words.js");
const { personEntry, normalizeGenderedText } = require("../tools/load-content.js").loadContent();

// Seitentext, wie ihn de.wiktionary liefert (gekürzt).
const entry = (word, plural, extra = "", lang = "Deutsch") =>
  `== ${word} ({{Sprache|${lang}}}) ==\n{{Deutsch Substantiv Übersicht\n|Genus=m\n` +
  `|Nominativ Singular=${word}\n|Nominativ Plural=${plural}\n}}\n${extra}\n`;
const fem  = word => `{{Weibliche Wortformen}}\n:[1] [[${word}]]\n\n{{Oberbegriffe}}\n:[1] [[Person]]`;
const masc = word => `{{Männliche Wortformen}}\n:[1] [[${word}]]\n`;

const build = pages => personLines(new Map(
  Object.entries(pages).map(([title, text]) => [title, parsePage(text)])));

test("Wortliste: Plural und Femininum werden verkürzt gespeichert", () => {
  assert.deepEqual(build({
    Lehrer:    entry("Lehrer", "Lehrer", fem("Lehrerin")),
    Student:   entry("Student", "Studenten", fem("Studentin")),
    Bischof:   entry("Bischof", "Bischöfe", fem("Bischöfin")),
    Förderer:  entry("Förderer", "Förderer", fem("Förderin")),
  }), ["Bischof;Bischöfe;Bischöfin", "Förderer;;Förderin", "Lehrer", "Student;-en"]);
});

test("Wortliste: nur Personen, auch wenn nur das Femininum verweist", () => {
  assert.deepEqual(build({
    Termin:    entry("Termin", "Termine"),                                 // keine Person
    Akteur:    entry("Akteur", "Akteure"),
    Akteurin:  entry("Akteurin", "Akteurinnen", masc("Akteur")),
    News:      entry("News", "—", fem("Newsin")),                          // ohne Plural
    Driver:    entry("Driver", "Drivers", fem("Driverin"), "Englisch"),
  }), ["Akteur;-e"]);
});

test("Wortliste: bei mehreren Einträgen zählt die Person", () => {
  assert.deepEqual(build({
    Leiter: entry("Leiter", "Leitern") + entry("Leiter", "Leiter", fem("Leiterin")),
  }), ["Leiter"]);
});

test("Wortliste: getrennte Einträge unter einer Sprachüberschrift", () => {
  const section = (word, plural, extra = "") =>
    entry(word, plural, extra).replace(/^==.*\n/, "=== {{Wortart|Substantiv|Deutsch}} ===\n");
  assert.deepEqual(build({
    Alphabet: "== Alphabet ({{Sprache|Deutsch}}) ==\n" + section("Alphabet", "Alphabete") +
              section("Alphabet", "Alphabeten", fem("Alphabetin")),
  }), ["Alphabet;-en"]);
});

test("Wortliste: jedes Femininum führt nur zu seinem eigenen Maskulinum", () => {
  assert.deepEqual(build({
    Torwart:  entry("Torwart", "Torwarte", fem("Keeperin")),               // anderes Wort
    Mähre:    entry("Mähre", "Mähren", fem("Mährin")),
    Mährer:   entry("Mährer", "Mährer", fem("Mährin")),
    Ahn:      entry("Ahn", "Ahnen", fem("Ahnin")),
    Ahne:     entry("Ahne", "Ahnen", fem("Ahnin")),
  }), ["Ahn;-en", "Ahne;-n", "Mähre;-n", "Mährer;;Mährin", "Torwart;-e"]);
});

test("Wortliste: ein Stamm mit eigener Bedeutung wird markiert", () => {
  assert.deepEqual(build({
    Zauberer: entry("Zauberer", "Zauberer", fem("Zauberin")),
    Zauber:   entry("Zauber", "Zauber"),
  }), ["Zauberer;;Zauberin!"]);
});

test("person-words.js: erzeugte Datei hat das erwartete Format", () => {
  const words = globalThis.NOGENDER_PERSON_WORDS;
  const lines = words.trim().split("\n");
  assert.ok(lines.length > 5000, `nur ${lines.length} Wörter`);
  assert.ok(fileContent(lines).includes("`" + words + "`"));
  for (const line of lines) {
    assert.match(line, /^\p{Lu}\p{Ll}+(?:;(?:-\p{Ll}+|\p{Lu}\p{Ll}+)?(?:;\p{Lu}\p{Ll}+in!?)*)?$/u);
  }
  assert.equal(new Set(lines.map(l => l.split(";")[0])).size, lines.length, "doppelte Einträge");
});

test("personEntry: Maskulinum, Femininum-Stamm und unbekannte Wörter", () => {
  const forms = stem => { const e = personEntry(stem); return e && [e.sg, e.m, e.pl]; };
  assert.deepEqual(forms("maurer"), ["Maurer", undefined, "Maurer"]);
  assert.deepEqual(forms("bischof"), ["Bischof", undefined, "Bischöfe"]);
  assert.deepEqual(forms("bischöf"), ["Bischöfin", "Bischof", "Bischöfe"]);
  assert.deepEqual(forms("barbar"), ["Barbar", undefined, "Barbaren"]);
  assert.deepEqual(forms("ries"), ["Riese", undefined, "Riesen"]);
  for (const word of ["termin", "farbe", "check", "maure", "aurer", "in", "x"]) {
    assert.equal(personEntry(word), null, word);
  }
});

test("seltene Wörter werden ohne Netz aufgelöst", () => {
  for (const [input, output] of [
    ["Barbar:innen", "Barbaren"],
    ["die Bischöf*innen", "die Bischöfe"],
    ["jede:r Bischöf:in", "jeder Bischof"],
    ["mit Chirurg:innen", "mit Chirurgen"],
    ["Zauber:innen", "Zauberer"],
    ["Belgier:innen", "Belgier"],
    ["Gemeinderät:innen", "Gemeinderäte"],
    ["Milchbauer:innen", "Milchbauern"],
    ["MaurerInnen", "Maurer"],
    ["Zauber/In", "Zauber/In"],                       // "Zauber" allein belegt keine Person
  ]) assert.equal(normalizeGenderedText(input), output, input);
});
