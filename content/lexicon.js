// SPDX-License-Identifier: GPL-3.0-or-later
// Kuratierte Wörterbücher und Nachschlagen in person-words.js.
//
//   LEXICON            Kuratierte, autoritative Liste häufiger/unregelmäßiger Personenwörter.
//   personEntry        Schlägt in person-words.js nach: Personenbezeichnungen aus dem
//                      Wiktionary, als Datei mitgeliefert (kein Netzzugriff).
//   PSEUDO_FEM         Kuratierte Pseudo-Feminina ("Menschin", "Mitgliedin") → echtes Grundwort.
//   PARTICIPLE         Kuratierte Partizip-Substantive ("Studierende") → echtes Nomen (Allowlist).
(() => {
  "use strict";

  // ─────────────────────────────────────────────────────────────
  // PERSONENWÖRTER (person-words.js)
  // ─────────────────────────────────────────────────────────────

  const PERSON_WORDS = globalThis.NOGENDER_PERSON_WORDS ?? "";

  // Die Zeile, in der `field` (samt Trennzeichen davor) als ganzes Feld steht, oder null.
  // Gesucht wird direkt im Text: Das Skript läuft in jedem Frame, eine Map mit allen
  // Wörtern würde dort jedes Mal aufgebaut, obwohl meist nur wenige gebraucht werden.
  function findPersonLine(field) {
    for (let i = PERSON_WORDS.indexOf(field); i >= 0; i = PERSON_WORDS.indexOf(field, i + 1)) {
      if (!"\n;!".includes(PERSON_WORDS[i + field.length])) continue;
      const start = field[0] === "\n" ? i + 1 : PERSON_WORDS.lastIndexOf("\n", i) + 1;
      return PERSON_WORDS.slice(start, PERSON_WORDS.indexOf("\n", start));
    }
    return null;
  }

  const personEntries = new Map();   // bereits nachgeschlagene Stämme → Eintrag | null

  // Eintrag zum gegenderten Stamm, aufgebaut wie im LEXICON (`sg`, `pl`, `m`). Der Stamm ist
  // das Maskulinum ("Bischof:innen") oder das Femininum ohne "-in" ("Bischöf:innen").
  // `ambiguous`: Der Stamm ist auch ein anderes Wort ("Zauber") und belegt keine Person.
  function personEntry(stem) {
    const lower = stem.toLowerCase();
    if (!personEntries.has(lower)) personEntries.set(lower, readPersonEntry(lower));
    return personEntries.get(lower);
  }

  function readPersonEntry(lower) {
    const word = lower[0].toUpperCase() + lower.slice(1);
    const line = findPersonLine("\n" + word) ?? findPersonLine(";" + word + "in");
    if (!line) return null;
    const [masc, plural = "", ...feminine] = line.split(";");
    const pl = !plural ? masc : plural[0] === "-" ? masc + plural.slice(1) : plural;
    const ambiguous = masc !== word && feminine.includes(word + "in!");
    // Umlaut-Stämme lösen wie im LEXICON zum Femininum auf ("Bischöf:in" → "Bischöfin").
    return masc.startsWith(word)
      ? { sg: masc, pl, ambiguous }
      : { sg: word + "in", m: masc, pl, ambiguous };
  }

  function isPersonWord(stem) {
    const lower = stem.toLowerCase();
    if (LEXICON.has(lower)) return true;
    const entry = personEntry(lower);
    return !!entry && !entry.ambiguous;
  }

  // ─────────────────────────────────────────────────────────────
  // LEXIKON (Fallback)
  // ─────────────────────────────────────────────────────────────

  // Schlüssel = gegenderter Stamm (ohne End-e: "kolleg" für "Kolleg:innen"). `sg`/`pl`
  // sind die aufgelösten Formen. Optional: `m` = Maskulinum, falls `sg` feminin ist
  // (s. u.), und `exact` = nur als ganzes Wort, nicht als Kompositum-Kopf verwenden.
  const LEXICON = new Map([
    // Umlaut-Stämme: Singular zur natürlichen Femininform ("Ärzt:in" → "Ärztin"). Steht
    // ein maskulines oder gegendertes Determinativ davor, passt nur das Maskulinum `m`
    // ("jede:r Ärzt:in" → "jeder Arzt").
    ["ärzt",            { sg:"Ärztin",     m:"Arzt",      pl:"Ärzte"     }],
    ["anwält",          { sg:"Anwältin",   m:"Anwalt",    pl:"Anwälte"   }],
    ["köch",            { sg:"Köchin",     m:"Koch",      pl:"Köche"     }],
    ["bäuer",           { sg:"Bäuerin",    m:"Bauer",     pl:"Bauern"    }],
    ["französ",         { sg:"Französin",  m:"Franzose",  pl:"Franzosen" }],
    ["jüd",             { sg:"Jüdin",      m:"Jude",      pl:"Juden"     }],
    ["gäst",            { sg:"Gästin",     m:"Gast",      pl:"Gäste"     }],
    ["vorständ",        { sg:"Vorständin", m:"Vorstand",  pl:"Vorstände" }],
    // Umlaut-Plurale
    ["koch",            { sg:"Koch",               pl:"Köche"              }],
    // -e/-en-Plurale (Stamm ≠ Singular oder irregulärer Plural)
    ["bauer",           { sg:"Bauer",              pl:"Bauern"             }],
    ["milchbauer",      { sg:"Milchbauer",         pl:"Milchbauern"        }],   // in person-words.js falsch
    ["nachbar",         { sg:"Nachbar",            pl:"Nachbarn"           }],
    ["kolleg",          { sg:"Kollege",            pl:"Kollegen"           }],
    ["sklav",           { sg:"Sklave",             pl:"Sklaven"            }],
    ["freund",          { sg:"Freund",             pl:"Freunde"            }],
    ["wirt",            { sg:"Wirt",               pl:"Wirte"              }],
    // Schwache Maskulina auf -e (Stamm ohne End-e: "Kund:in" → "Kunde")
    ["kund",            { sg:"Kunde",              pl:"Kunden"             }],
    ["expert",          { sg:"Experte",            pl:"Experten"           }],
    ["genoss",          { sg:"Genosse",            pl:"Genossen"           }],
    ["türk",            { sg:"Türke",              pl:"Türken"             }],
    ["griech",          { sg:"Grieche",            pl:"Griechen"           }],
    ["tschech",         { sg:"Tscheche",           pl:"Tschechen"          }],
    ["slowak",          { sg:"Slowake",            pl:"Slowaken"           }],
    // "zeug" nicht als Kompositum-Kopf: Fahrzeug, Werkzeug, Flugzeug … sind keine Personen.
    ["zeug",            { sg:"Zeuge",              pl:"Zeugen",   exact:true }],
    ["augenzeug",       { sg:"Augenzeuge",         pl:"Augenzeugen"        }],
    // -oge/-ogen
    ["pädagog",         { sg:"Pädagoge",           pl:"Pädagogen"          }],
    ["psycholog",       { sg:"Psychologe",         pl:"Psychologen"        }],
    ["soziolog",        { sg:"Soziologe",          pl:"Soziologen"         }],
    ["biolog",          { sg:"Biologe",            pl:"Biologen"           }],
    ["philolog",        { sg:"Philologe",          pl:"Philologen"         }],
    ["elementarpädagog",{ sg:"Elementarpädagoge",  pl:"Elementarpädagogen" }],
    // -ekt/-eten/-eut/-ot (schwache Deklination)
    ["architekt",       { sg:"Architekt",          pl:"Architekten"        }],
    ["athlet",          { sg:"Athlet",             pl:"Athleten"           }],
    ["therapeut",       { sg:"Therapeut",          pl:"Therapeuten"        }],
    ["pilot",           { sg:"Pilot",              pl:"Piloten"            }],
    // -at/-aten
    ["kandidat",        { sg:"Kandidat",           pl:"Kandidaten"         }],
    ["diplomat",        { sg:"Diplomat",           pl:"Diplomaten"         }],
    ["soldat",          { sg:"Soldat",             pl:"Soldaten"           }],
    ["demokrat",        { sg:"Demokrat",           pl:"Demokraten"         }],
    // -ant/-anten
    ["praktikant",      { sg:"Praktikant",         pl:"Praktikanten"       }],
    ["migrant",         { sg:"Migrant",            pl:"Migranten"          }],
    ["demonstrant",     { sg:"Demonstrant",        pl:"Demonstranten"      }],
    // -ent/-enten
    ["student",         { sg:"Student",            pl:"Studenten"          }],
    ["patient",         { sg:"Patient",            pl:"Patienten"          }],
    ["dozent",          { sg:"Dozent",             pl:"Dozenten"           }],
    ["absolvent",       { sg:"Absolvent",          pl:"Absolventen"        }],
    ["referent",        { sg:"Referent",           pl:"Referenten"         }],
    ["produzent",       { sg:"Produzent",          pl:"Produzenten"        }],
    ["präsident",       { sg:"Präsident",          pl:"Präsidenten"        }],
    // -ist/-isten
    ["aktivist",        { sg:"Aktivist",           pl:"Aktivisten"         }],
    ["journalist",      { sg:"Journalist",         pl:"Journalisten"       }],
    ["kommunist",       { sg:"Kommunist",          pl:"Kommunisten"        }],
    ["terrorist",       { sg:"Terrorist",          pl:"Terroristen"        }],
    ["jurist",          { sg:"Jurist",             pl:"Juristen"           }],
    ["polizist",        { sg:"Polizist",           pl:"Polizisten"         }],
    ["spezialist",      { sg:"Spezialist",         pl:"Spezialisten"       }],
    // -eur/-eure (den Plural kann toPlural; die Einträge sichern die Personen-Erkennung)
    ["ingenieur",       { sg:"Ingenieur",          pl:"Ingenieure"         }],
    ["redakteur",       { sg:"Redakteur",          pl:"Redakteure"         }],
    ["friseur",         { sg:"Friseur",            pl:"Friseure"           }],
    ["monteur",         { sg:"Monteur",            pl:"Monteure"           }],
    ["akteur",          { sg:"Akteur",             pl:"Akteure"            }],
    // -or/-oren
    ["autor",           { sg:"Autor",              pl:"Autoren"            }],
    ["professor",       { sg:"Professor",          pl:"Professoren"        }],
    ["direktor",        { sg:"Direktor",           pl:"Direktoren"         }],
    ["moderator",       { sg:"Moderator",          pl:"Moderatoren"        }],
    ["administrator",   { sg:"Administrator",      pl:"Administratoren"    }],
    ["investor",        { sg:"Investor",           pl:"Investoren"         }],
    // Plural auf -s bzw. -e (Lehnwörter)
    ["chef",            { sg:"Chef",               pl:"Chefs"              }],
    ["fan",             { sg:"Fan",                pl:"Fans"               }],
    ["hotelier",        { sg:"Hotelier",           pl:"Hoteliers"          }],
    ["bankier",         { sg:"Bankier",            pl:"Bankiers"           }],
    ["kapitän",         { sg:"Kapitän",            pl:"Kapitäne"           }],
    // -er/-er (gleicher Plural, häufig gegendert)
    ["pfleger",         { sg:"Pfleger",            pl:"Pfleger"            }],
    ["bürger",          { sg:"Bürger",             pl:"Bürger"             }],
    ["teilnehmer",      { sg:"Teilnehmer",         pl:"Teilnehmer"         }],
    ["mitarbeiter",     { sg:"Mitarbeiter",        pl:"Mitarbeiter"        }],
    ["politiker",       { sg:"Politiker",          pl:"Politiker"          }],
    ["lehrer",          { sg:"Lehrer",             pl:"Lehrer"             }],
    ["schüler",         { sg:"Schüler",            pl:"Schüler"            }],
    ["arbeiter",        { sg:"Arbeiter",           pl:"Arbeiter"           }],
    ["leser",           { sg:"Leser",              pl:"Leser"              }],
    ["richter",         { sg:"Richter",            pl:"Richter"            }],
    ["sprecher",        { sg:"Sprecher",           pl:"Sprecher"           }],
    ["nutzer",          { sg:"Nutzer",             pl:"Nutzer"             }],
    ["entwickler",      { sg:"Entwickler",         pl:"Entwickler"         }],
    ["programmierer",   { sg:"Programmierer",      pl:"Programmierer"      }],
    ["dienstleister",   { sg:"Dienstleister",      pl:"Dienstleister"      }],
    ["forscher",        { sg:"Forscher",           pl:"Forscher"           }],
    ["unternehmer",     { sg:"Unternehmer",        pl:"Unternehmer"        }],
    ["wissenschaftler", { sg:"Wissenschaftler",    pl:"Wissenschaftler"    }],
    ["berater",         { sg:"Berater",            pl:"Berater"            }],
    ["fahrer",          { sg:"Fahrer",             pl:"Fahrer"             }],
    ["händler",         { sg:"Händler",            pl:"Händler"            }],
    ["künstler",        { sg:"Künstler",           pl:"Künstler"           }],
    ["musiker",         { sg:"Musiker",            pl:"Musiker"            }],
    ["trainer",         { sg:"Trainer",            pl:"Trainer"            }],
    ["bewohner",        { sg:"Bewohner",           pl:"Bewohner"           }],
    ["besucher",        { sg:"Besucher",           pl:"Besucher"           }],
    ["einwohner",       { sg:"Einwohner",          pl:"Einwohner"          }],
    ["anwohner",        { sg:"Anwohner",           pl:"Anwohner"           }],
    ["eigentümer",      { sg:"Eigentümer",         pl:"Eigentümer"         }],
    ["verbraucher",     { sg:"Verbraucher",        pl:"Verbraucher"        }],
    ["gründer",         { sg:"Gründer",            pl:"Gründer"            }],
    // "Förder:innen" → Stamm "Förder"; das Maskulinum ist "Förderer" (Fem. "Förderin").
    ["förder",          { sg:"Förderer",           pl:"Förderer"           }],
    ["helfer",          { sg:"Helfer",             pl:"Helfer"             }],
    ["spieler",         { sg:"Spieler",            pl:"Spieler"            }],
    ["wähler",          { sg:"Wähler",             pl:"Wähler"             }],
    ["gegner",          { sg:"Gegner",             pl:"Gegner"             }],
    ["partner",         { sg:"Partner",            pl:"Partner"            }],
    ["leiter",          { sg:"Leiter",             pl:"Leiter"             }],
    ["meister",         { sg:"Meister",            pl:"Meister"            }],
    ["minister",        { sg:"Minister",           pl:"Minister"           }],
    ["kanzler",         { sg:"Kanzler",            pl:"Kanzler"            }],
    ["vertreter",       { sg:"Vertreter",          pl:"Vertreter"          }],
    ["nehmer",          { sg:"Nehmer",             pl:"Nehmer"             }],
    ["geber",           { sg:"Geber",              pl:"Geber"              }],
    ["täter",           { sg:"Täter",              pl:"Täter"              }],
    ["sportler",        { sg:"Sportler",           pl:"Sportler"           }],
    ["erzieher",        { sg:"Erzieher",           pl:"Erzieher"           }],
    ["käufer",          { sg:"Käufer",             pl:"Käufer"             }],
    ["hersteller",      { sg:"Hersteller",         pl:"Hersteller"         }],
    ["betreuer",        { sg:"Betreuer",           pl:"Betreuer"           }],
    ["zuschauer",       { sg:"Zuschauer",          pl:"Zuschauer"          }],
    ["zuhörer",         { sg:"Zuhörer",            pl:"Zuhörer"            }],
    ["kämpfer",         { sg:"Kämpfer",            pl:"Kämpfer"            }],
    ["designer",        { sg:"Designer",           pl:"Designer"           }],
    ["manager",         { sg:"Manager",            pl:"Manager"            }],
    // Häufig in Banken, Verwaltung, Wohnen (Mieter, Kontoinhaber, Steuerzahler …)
    ["mieter",          { sg:"Mieter",             pl:"Mieter"             }],
    ["inhaber",         { sg:"Inhaber",            pl:"Inhaber"            }],
    ["anleger",         { sg:"Anleger",            pl:"Anleger"            }],
    ["sparer",          { sg:"Sparer",             pl:"Sparer"             }],
    ["empfänger",       { sg:"Empfänger",          pl:"Empfänger"          }],
    ["zahler",          { sg:"Zahler",             pl:"Zahler"             }],
    ["rentner",         { sg:"Rentner",            pl:"Rentner"            }],
    ["schuldner",       { sg:"Schuldner",          pl:"Schuldner"          }],
    ["gläubiger",       { sg:"Gläubiger",          pl:"Gläubiger"          }],
    ["vermittler",      { sg:"Vermittler",         pl:"Vermittler"         }],
    ["makler",          { sg:"Makler",             pl:"Makler"             }],
    ["azubi",           { sg:"Azubi",              pl:"Azubis"             }],
  ]);

  // Pseudo-Feminina: künstliche -in-Ableitungen zu Grundwörtern, die schon alle
  // Geschlechter umfassen (der Mensch, das Mitglied, die Fachkraft). Sie stehen in keinem
  // Wörterbuch oder nur als Scherzwort ("Menschin") – deshalb ist der Rückbau praktisch
  // falsch-treffer-frei und braucht keine Heuristik, nur diese kuratierte Tabelle. NICHT
  // hierher gehören echte Feminina, die eine konkrete Frau bezeichnen: "Vorständin" und
  // "Gästin" bleiben wie "Ärztin" oder "Freundin" stehen. Schlüssel = kleingeschriebene
  // Singularform; der Plural wird über das angehängte "nen" (Mitgliedin → Mitgliedinnen)
  // im Muster erkannt. `g` = Genus des Grundworts (m/n/f) für die Artikel-Kongruenz.
  const PSEUDO_FEM = new Map([
    ["menschin",     { sg:"Mensch",    pl:"Menschen",   g:"m" }],
    ["mitgliedin",   { sg:"Mitglied",  pl:"Mitglieder", g:"n" }],
    ["mitgliederin", { sg:"Mitglied",  pl:"Mitglieder", g:"n" }],
    ["fachkräftin",  { sg:"Fachkraft", pl:"Fachkräfte", g:"f" }],
  ]);

  // Substantivierte Partizipien als Gender-Ersatz ("Studierende" statt "Studenten").
  // ALLOWLIST-ONLY: nur diese kuratierten Stämme werden umgewandelt; jedes andere
  // -nd-Wort bleibt unangetastet (so sind echte Partizip-Substantive wie "Reisende",
  // "Vorsitzende", "Auszubildende" automatisch sicher). Schlüssel = Partizip-Stamm OHNE
  // Adjektivendung ("studierend"); `m`/`f` = maskuline/feminine Nominativ-Singular-Form
  // (f=null, wenn es kein sauberes Femininum gibt, z. B. Flüchtling), `pl` = Plural.
  const PARTICIPLE = new Map([
    ["antragstellend", { m:"Antragsteller", f:"Antragstellerin", pl:"Antragsteller" }],
    ["anwohnend",      { m:"Anwohner",      f:"Anwohnerin",      pl:"Anwohner"      }],
    ["ausbildend",     { m:"Ausbilder",     f:"Ausbilderin",     pl:"Ausbilder"     }],
    ["beratend",       { m:"Berater",       f:"Beraterin",       pl:"Berater"       }],
    ["besuchend",      { m:"Besucher",      f:"Besucherin",      pl:"Besucher"      }],
    ["demonstrierend", { m:"Demonstrant",   f:"Demonstrantin",   pl:"Demonstranten" }],
    ["flüchtend",      { m:"Flüchtling",    f:null,              pl:"Flüchtlinge"   }],
    ["forschend",      { m:"Forscher",      f:"Forscherin",      pl:"Forscher"      }],
    ["helfend",        { m:"Helfer",        f:"Helferin",        pl:"Helfer"        }],
    ["konsumierend",   { m:"Konsument",     f:"Konsumentin",     pl:"Konsumenten"   }],
    ["lehrend",        { m:"Lehrer",        f:"Lehrerin",        pl:"Lehrer"        }],
    ["lesend",         { m:"Leser",         f:"Leserin",         pl:"Leser"         }],
    ["mitarbeitend",   { m:"Mitarbeiter",   f:"Mitarbeiterin",   pl:"Mitarbeiter"   }],
    ["nutzend",        { m:"Nutzer",        f:"Nutzerin",        pl:"Nutzer"        }],
    ["pendelnd",       { m:"Pendler",       f:"Pendlerin",       pl:"Pendler"       }],
    ["pflegend",       { m:"Pfleger",       f:"Pflegerin",       pl:"Pfleger"       }],
    ["promovierend",   { m:"Doktorand",     f:"Doktorandin",     pl:"Doktoranden"   }],
    ["radfahrend",     { m:"Radfahrer",     f:"Radfahrerin",     pl:"Radfahrer"     }],
    ["studierend",     { m:"Student",       f:"Studentin",       pl:"Studenten"     }],
    ["teilnehmend",    { m:"Teilnehmer",    f:"Teilnehmerin",    pl:"Teilnehmer"    }],
    ["wählend",        { m:"Wähler",        f:"Wählerin",        pl:"Wähler"        }],
    ["zufußgehend",    { m:"Fußgänger",     f:"Fußgängerin",     pl:"Fußgänger"     }],
    ["zuhörend",       { m:"Zuhörer",       f:"Zuhörerin",       pl:"Zuhörer"       }],
    ["zuschauend",     { m:"Zuschauer",     f:"Zuschauerin",     pl:"Zuschauer"     }],
  ]);

  Object.assign(globalThis.NOGENDER, {
    personEntry, isPersonWord, LEXICON, PSEUDO_FEM, PARTICIPLE,
  });
})();
