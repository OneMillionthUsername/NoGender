// SPDX-License-Identifier: GPL-3.0-or-later
// Erzeugt person-words.js: alle Personenbezeichnungen mit weiblicher Form aus dem
// deutschsprachigen Wiktionary. Liest den offiziellen Datenabzug (XML) von der
// Standardeingabe, damit die vielen Einzelseiten nicht über die API geladen werden müssen:
//
//   curl -O https://dumps.wikimedia.org/dewiktionary/latest/dewiktionary-latest-pages-articles.xml.bz2
//   bzip2 -dc dewiktionary-latest-pages-articles.xml.bz2 | node tools/build-person-words.js
const fs = require("node:fs");
const path = require("node:path");

const WORD = /^\p{Lu}\p{Ll}+$/u;   // ohne Abkürzungen, Bindestriche und Leerzeichen

// Inhalt eines Abschnitts wie "{{Weibliche Wortformen}}" bis zur nächsten Überschrift.
function linkedWords(section, heading) {
  const start = section.indexOf("{{" + heading + "}}");
  if (start < 0) return null;
  const body = section.slice(start + heading.length + 4).split(/^(?:\{\{|=)/m)[0];
  return [...body.matchAll(/\[\[([^\]|#]+)(?:[|#][^\]]*)?\]\]/g)]
    .map(m => m[1].trim()).filter(w => WORD.test(w));
}

// de.wiktionary gliedert nach "== Wort ({{Sprache|Deutsch}}) ==" und darunter je Eintrag nach
// "=== {{Wortart|Substantiv|Deutsch}} ===". Eine Seite kann mehrere deutsche Einträge haben
// ("Leiter" m = Person, "Leiter" f = Steiggerät). `feminine`/`masculine` sind die verlinkten
// Wortformen oder null; dass es weibliche gibt, ist das Signal für eine Personenbezeichnung.
function parsePage(wikitext) {
  return wikitext
    .split(/^(?===[^=])/m)
    .filter(s => /^==[^=\n]*\{\{Sprache\|Deutsch\}\}/.test(s))
    .flatMap(s => s.split(/^(?====[^=])/m))
    .flatMap(section => {
      const table = section.match(/\{\{Deutsch Substantiv Übersicht([\s\S]*?)\}\}/i);
      if (!table) return [];
      const plural = table[1].match(/\|\s*Nominativ Plural\s*(?:1|\*)?\s*=\s*([^|}\n]+)/i)?.[1]
        .replace(/<[^>]*>|\[\[|\]\]|'{2,}/g, "").trim();
      return [{
        plural: plural && WORD.test(plural) ? plural : null,   // "—" = kein Plural
        feminine: linkedWords(section, "Weibliche Wortformen"),
        masculine: linkedWords(section, "Männliche Wortformen"),
      }];
    });
}

// Gehört das Femininum zum selben Wort ("Ärztin" zu "Arzt", "Bayrin" zu "Bayer")? Das
// Wiktionary nennt auch andere Wörter mit gleicher Bedeutung ("Keeperin" bei "Torwart").
function isSameWord(masc, fem) {
  const fold = s => s.toLowerCase().replace(/ä/g, "a").replace(/ö/g, "o").replace(/ü/g, "u");
  const m = fold(masc), stem = fold(fem.slice(0, -2));
  return m.startsWith(stem.length > 3 ? stem.slice(0, -1) : stem);
}

// `pages`: Map Titel → Ergebnis von parsePage. Ergebnis: eine Zeile je Maskulinum im
// Format, das person-words.js beschreibt.
function personLines(pages) {
  // Die Zuordnung steht mal beim Maskulinum, mal nur beim Femininum ("Akteurin").
  const feminine = new Map();
  const link = (masc, fem) => {
    if (!feminine.has(masc)) feminine.set(masc, new Set());
    if (fem && /.in$/.test(fem) && isSameWord(masc, fem)) feminine.get(masc).add(fem);
  };
  for (const [title, entries] of pages) {
    for (const e of entries) {
      if (e.feminine) { link(title); e.feminine.forEach(f => link(title, f)); }
      if (/.in$/.test(title)) e.masculine?.forEach(m => link(m, title));
    }
  }

  const plurals = new Map();
  for (const masc of feminine.keys()) {
    const entries = pages.get(masc) ?? [];
    const plural = (entries.find(e => e.feminine && e.plural) ?? entries.find(e => e.plural))?.plural;
    if (plural) plurals.set(masc, plural);
  }

  // Jeder Stamm führt zu genau einem Maskulinum: zum gleichlautenden ("Ahn" vor "Ahne"),
  // sonst bevorzugt zu dem auf "-er" ("Mährin" → "Mährer", nicht "Mähre").
  const mascFor = new Map();
  for (const masc of [...plurals.keys()].sort()) {
    for (const fem of feminine.get(masc)) {
      const stem = fem.slice(0, -2);
      if (!plurals.has(stem) && (!mascFor.has(fem) || masc === stem + "er")) mascFor.set(fem, masc);
    }
  }

  const lines = [];
  for (const [masc, plural] of plurals) {
    // Ist der Stamm selbst ein anderes Wort ("Zauber" zu "Zauberin"), belegt er keine Person.
    const extra = [...feminine.get(masc)].filter(f => mascFor.get(f) === masc).sort()
      .map(f => pages.has(f.slice(0, -2)) ? f + "!" : f);
    const short = plural === masc ? ""
      : plural.startsWith(masc) ? "-" + plural.slice(masc.length) : plural;
    lines.push([masc, short, ...extra].join(";").replace(/;$/, ""));
  }
  return lines.sort((a, b) => a < b ? -1 : 1);
}

function fileContent(lines) {
  return `// SPDX-License-Identifier: CC-BY-SA-4.0
// Erzeugt von tools/build-person-words.js – nicht von Hand ändern.
// Quelle: deutschsprachiges Wiktionary (https://de.wiktionary.org), CC BY-SA 4.0,
// https://creativecommons.org/licenses/by-sa/4.0/ – Auszug der Wortformen.
//
// Eine Zeile je Personenbezeichnung: Maskulinum;Plural;Feminina
//   Plural   leer = wie Singular, "-en" = angehängte Endung, sonst ausgeschrieben.
//   Feminina nur, wenn sie nicht Maskulinum + "in" lauten. "!" = Der Stamm ist auch ein
//            anderes Wort ("Zauber") und belegt deshalb keine Person.
globalThis.NOGENDER_PERSON_WORDS = \`
${lines.join("\n")}
\`;
`;
}

const unescapeXml = s => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">")
  .replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, "&");

async function readDump(stream) {
  const pages = new Map();
  let buffer = "";
  for await (const chunk of stream.setEncoding("utf8")) {
    const parts = (buffer + chunk).split("</page>");
    buffer = parts.pop();
    for (const page of parts) {
      const title = page.match(/<title>([^<]*)<\/title>/)?.[1];
      if (!title || !WORD.test(title) || !page.includes("<ns>0</ns>")) continue;
      const entries = parsePage(unescapeXml(page.match(/<text[^>]*>([\s\S]*?)<\/text>/)?.[1] ?? ""));
      if (entries.length) pages.set(title, entries);
    }
  }
  return pages;
}

if (require.main === module) {
  readDump(process.stdin).then(pages => {
    const lines = personLines(pages);
    if (lines.length < 5000) throw new Error(`Nur ${lines.length} Wörter gefunden – Abzug unvollständig?`);
    fs.writeFileSync(path.join(__dirname, "..", "content", "person-words.js"), fileContent(lines));
    console.log(`${pages.size} Substantive gelesen, ${lines.length} Personenbezeichnungen geschrieben.`);
  }).catch(err => { console.error(err.message); process.exitCode = 1; });
}

module.exports = { parsePage, personLines, fileContent };
