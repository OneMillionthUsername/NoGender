# NoGender

Eine Browser-Erweiterung für **Firefox, Chrome, Edge und Brave**, die künstlich gegenderte
Formen auf Webseiten durch natürliches Deutsch ersetzt – z. B. `Ärzt:innen` → `Ärzte`, `Lehrer*innen` → `Lehrer`,
`jede:r` → `jeder` – und **Doppelnennungen** kürzt: `Bürgerinnen und Bürger` → `Bürger`.
Natürliche Formen (`Ärztin`, `Lehrerinnen`, `meine Freundinnen`) bleiben unangetastet;
nur wo dieselbe Gruppe zusätzlich im Maskulinum genannt wird, entfällt die Dopplung.

Die Erweiterung arbeitet vollständig lokal und stellt keine Netzanfragen (siehe
[Datenschutz](#datenschutz)).

## Funktionsumfang

- **Viele Marker**: `:`, `*`, `·`, `•`, `‧`, `∙`, `⋅`, `⋆`, `_`, `/` sowie die
  typografischen Varianten `∗`, `⁎`, `꞉`, `∶` (z. B. `Mieter:innen`, `Mieter*innen`, `Mieter_innen`)
  und alle übrigen Unicode-Asterisken wie `✱`, `✳`, `✽`, `❋`, `＊` (`Mieter✱innen`).
- **Singular & Plural**: `Ärzt:in` → `Ärztin`, `Ärzt:innen` → `Ärzte`.
- **Binnen-I**: `LehrerInnen` → `Lehrer`, `BürgerIn` → `Bürger`.
- **Klammerformen**: `Lehrer(innen)` → `Lehrer`, `Bürger(in)` → `Bürger`.
- **Adjektiv-/Pronomenformen**: `jede:r` → `jeder`, `ein:e` → `ein`, `jeder:m` → `jedem`.
- **Artikel-/Pronomenpaare**: `der*die Nutzer*in` → `der Nutzer`, `sie/er` → `er`,
  `seine:ihre` → `seine`. Nach solchen Determinativen passt sich auch das Nomen an
  (`jede:r Ärzt:in` → `jeder Arzt`).
- **Dativ-Plural** (konservativ): `nach Förder:innen` → `nach Förderern`, `mit Lehrer:innen` → `mit Lehrern` (nur bei eindeutigem Auslöser, siehe [bekannte Einschränkungen](#bekannte-einschränkungen)).
- **Artikel-Kongruenz im Singular**: `Die Kolleg:in` → `Der Kollege`, `Eine Mitarbeiter:in` → `Ein Mitarbeiter` (nur bei großgeschriebenem Determinativ am Satzanfang).
- **Doppelnennungen** (abschaltbar): `Bürgerinnen und Bürger` und `Bürger und Bürgerinnen`
  → `Bürger` – die Reihenfolge spielt keine Rolle. Ebenso mit `oder`, `sowie`, `bzw.`, `/`,
  `&` und Komma, im Dativ (`mit Lehrerinnen und Lehrern` → `mit Lehrern`), im Singular mit
  Artikeln (`die Ärztin oder der Arzt` → `der Arzt`, `jede Schülerin und jeder Schüler` →
  `jeder Schüler`), in Anreden (`Liebe Kolleginnen, liebe Kollegen` → `Liebe Kollegen`), mit
  Ergänzungsstrich (`Kinderärztinnen und -ärzte` → `Kinderärzte`, `Bürgerinnen- und
  Bürgerbeteiligung` → `Bürgerbeteiligung`) und als Pronomenpaar (`jede und jeder` → `jeder`).
  Wo beide Formen Information tragen, bleibt der Text stehen (siehe
  [Doppelnennungen](#doppelnennungen)).
- **Genus-Kürzel**: `Mitarbeiter (m/w/d)` → `Mitarbeiter`, ebenso `(m/f/d)`, `(w/m/x)`,
  `(all genders)`, `(gn)`.
- **Indefinitpronomen**: `mensch`/`frau` (als Ersatz für „man") → `man`.
- **Komposita**: `Bewegungsaktivist*innen` → `Bewegungsaktivisten`,
  `Lehrer*Innenzimmer` → `Lehrerzimmer`.
- **Eingebautes Wörterbuch**: ein Lexikon häufiger Personenbezeichnungen, ergänzt um
  rund 7.600 Personenwörter aus dem deutschsprachigen Wiktionary.
- **Vollständige Seitenabdeckung**: Textknoten, Attribute (`title`, `alt`, `aria-label`
  …), `<meta>`-Tags, Seitentitel, JSON-LD, SVG-Text und Shadow DOM – auch geschlossene
  Shadow Roots und Web Components, deren Code erst später lädt (z. B. Kommentarbereiche
  am Artikelende). Dynamisch nachgeladene Inhalte werden über einen `MutationObserver`
  mitverarbeitet.
- **Schont Eingaben und Code**: `input`, `textarea` und `contenteditable` werden nie
  verändert, ebenso Text in `pre`, `code`, `kbd` und `samp` – auch tief verschachtelt
  (Syntax-Highlighting) und auch, wenn er nachträglich hineingestreamt wird (KI-Chats).
- **Vorsichtig bei Mehrdeutigem**: `Termin: in zwei Wochen`, `Farbe: innen weiß` oder
  `Tür (innen)` sind normales Deutsch und bleiben stehen. Formen mit Leerzeichen am
  Marker (`Mieter: innen`) bleiben stehen – außer auf Seiten aus der Liste
  `SPACED_MARKER_DOMAINS` im Code; dort werden sie bei belegten Personenbezeichnungen
  ersetzt (Lexikon, Personenwörter oder dasselbe Wort kompakt gegendert irgendwo auf der
  Seite, `Mieter:innen`). Großes „I“ direkt am Marker (`Mieter*Innen`) gilt als eindeutig,
  außer nach `/` (`Außen/Innen`).

### Beispiele

| Vorher | Nachher |
| --- | --- |
| `Liebe Kolleg:innen` | `Liebe Kollegen` |
| `Ärzt:innen und Patient*innen` | `Ärzte und Patienten` |
| `jede:r Einzelne` | `jeder Einzelne` |
| `die Sklav*innen` | `die Sklaven` |
| `könnte mensch sagen` | `könnte man sagen` |
| `Liebe Bürgerinnen und Bürger` | `Liebe Bürger` |
| `mit Lehrern und Lehrerinnen` | `mit Lehrern` |
| `Die Ärztin oder der Arzt entscheidet` | `Der Arzt entscheidet` |

### Doppelnennungen

Gekürzt wird auf das Maskulinum, und nur, wenn das andere Glied nachweislich das Maskulinum
zum selben Wort ist (`Ärztinnen` ↔ `Ärzte`, `Bäuerinnen` ↔ `Bauern`). Es bleibt so stehen,
wie es im Text steht, samt Kasus. `Lehrerinnen und Schüler` oder `Damen und Herren` sind
keine Doppelnennungen.

Im Zweifel bleibt der Text unverändert – lieber eine Doppelnennung zu viel als eine
verfälschte Aussage. Diese **Ausschlussgruppe** wird nie gekürzt:

- **Eigene Zahlen je Glied**: `40 Lehrerinnen und 60 Lehrer`, `Lehrerinnen und Lehrer (40 bzw. 60)`.
  Eine Zahl nur vor dem ersten Glied gilt für beide und wird gekürzt: `rund 1.500 Polizistinnen
  und Polizisten` → `rund 1.500 Polizisten`, `zehn Prozent der Wählerinnen und Wähler` →
  `zehn Prozent der Wähler`.
- **Vergleich, Anteile, Geschlecht als Thema** im selben Satz: `Unterschiede zwischen
  Ärztinnen und Ärzten`, `der Anteil der Professorinnen und Professoren`, Sätze mit
  „Frauen", „Männer", „weiblich", „Geschlecht", „Gleichberechtigung", „Mehrheit" usw. – auch
  Texte über das Gendern selbst (`Doppelnennungen wie Bürgerinnen und Bürger`).
- **Betonung, Auswahl, Zuordnung**: `sowohl … als auch`, `entweder … oder`, `egal ob
  Lehrerin oder Lehrer`, Fragen mit „oder" (`Eher Lehrerinnen oder Lehrer?`), `Lehrerinnen
  bzw. Lehrer erhalten 100 bzw. 200 Euro`, Paare (`Ehepaare aus Ärztinnen und Ärzten`).
- **Zitat statt Verwendung**: `Die Paarform „Bürgerinnen und Bürger“`; ebenso Sätze über
  Sprache („Schreibweise", „Formulierung", „Anrede", „sprachlich").
- **Komma als Satzgrenze**: `Erst kamen die Lehrerinnen, Lehrer folgten später`,
  `die Lehrerinnen, die Lehrer ausbilden`. Ein Komma zählt nur als Bindeglied, wenn das
  zweite Glied eine Phrase abschließt (`Liebe Kolleginnen, liebe Kollegen,`).
- **Zwei Personen im Singular**: `der Arzt und die Ärztin`, `ein Lehrer und eine Lehrerin`.
  Im Singular wird nur bei „oder", „bzw." und „/" gekürzt, bei `jede … und jeder …` und in
  Anreden (`Liebe Kollegin, lieber Kollege`).
- **Unpassende Beifügungen**: `die jungen Lehrerinnen und die alten Lehrer`,
  `Wir suchen Lehrerinnen, nicht Lehrer`, `der Arzt oder eine Ärztin`.
- **Grammatik nicht sicher**: `die Ärztin oder Arzt` – der Artikel passt nicht zum Maskulinum.
- **Singular ohne Artikel ohne Personenbeleg** (Lexikon, Personenwörter, Endung wie -er):
  `Augustin oder August`.

## Installation

Für Chrome, Edge und Brave wird Chromium 121 oder neuer benötigt; für Firefox gilt
die Mindestversion 142. Alle vier Browser verwenden denselben Manifest-V3-Quelltext.

### Firefox (temporär, zum Testen)

1. Repository klonen oder als ZIP herunterladen.
2. In Firefox `about:debugging#/runtime/this-firefox` öffnen.
3. **„Temporäres Add-on laden…"** klicken und die `manifest.json` auswählen.

Die Erweiterung bleibt bis zum nächsten Firefox-Neustart aktiv.

### Chrome, Edge und Brave (lokal laden)

1. Repository klonen oder als ZIP herunterladen.
2. Die Erweiterungsverwaltung öffnen (`chrome://extensions`, `edge://extensions`
   oder `brave://extensions`) und den **Entwicklermodus** aktivieren.
3. **„Entpackte Erweiterung laden“** wählen und den Repository-Ordner auswählen.

### Mit `web-ext` (für die Entwicklung)

```bash
npm install
npm start          # startet Firefox mit geladener Erweiterung (Live-Reload)
```

## Bedienung

Über das Symbol in der Symbolleiste öffnet sich das Popup:

- **Ein/Aus-Schalter** für die gesamte Erweiterung. Beim Ausschalten kehrt der
  Originaltext sofort zurück, ohne dass die Seite neu lädt (Eingaben in Formularen bleiben
  erhalten). Inhalte, die eine Seite gerade ausgeblendet und aus dem Dokument entfernt hat,
  zeigen ihn erst nach dem Neuladen.
- **Partizip-Formen**: `Studierende` → `Studenten` usw. separat abschaltbar.
- **Doppelnennungen**: `Bürgerinnen und Bürger` → `Bürger` usw. separat abschaltbar.
- **Ausschlussliste**: einzelne Domains von der Verarbeitung ausnehmen –
  entweder die aktuelle Seite per Klick oder eine Domain manuell hinzufügen. Ein Eintrag
  gilt für alle Ports und Subdomains.
- **Debug-Modus**: protokolliert jede Ersetzung in der Browser-Konsole (F12).

Ob NoGender auf der aktuellen Seite arbeitet, zeigt schon das Symbol: Es ist **ausgegraut**,
wenn die Erweiterung ausgeschaltet oder die Seite ausgeschlossen ist. Im Popup steht dazu
der Status „Aktiv“ (grün), „Seite ausgeschlossen“ (gelb) oder „Deaktiviert“ (rot).
Auf internen Browser-Seiten (`about:` …) und in Firefox für Android bleibt das Symbol unverändert.

## Funktionsweise (Kurzüberblick)

1. Ein Vorfilter (`hasGenderCandidate`) prüft mit billigen, notwendigen Bedingungen
   (Buchstabe + Marker + „in“, Binnen-I, „(m/…“ …), ob ein Textknoten überhaupt eine
   gegenderte Form enthalten kann. Die allermeisten Knoten scheiden hier aus.
2. Trifft das zu, laufen spezialisierte Regex-Muster (Singular, Plural, Binnen-I,
   Klammern, Adjektivformen, Artikelpaare …) nacheinander über den Text.
   Kompakte Formen (`Lehrer:innen`) gelten als eindeutig; mit großem „I“ – und mit
   Leerzeichen, das nur auf Seiten aus `SPACED_MARKER_DOMAINS` aufgelöst wird – braucht
   es einen Beleg, dass der Stamm eine Personenbezeichnung ist (`markerFormKind`).
3. Der erkannte **Wortstamm** wird aufgelöst – zuerst über das eingebaute, maßgebliche
   `LEXICON`, dann über die Personenwörter (`personEntry`), zuletzt über regelbasierte
   Plural-/Singularbildung (`toPlural`, `toSingular`).
4. **Komposita** werden vom Wortende her am längsten passenden Stamm zerlegt
   (`Sozialarbeiter` → `Sozial` + `arbeiter`).
5. Groß-/Kleinschreibung des Originals wird übernommen (`preserveCase`).
6. Zuletzt kürzt `collapseDoublets` Doppelnennungen – mit eigenem Vorfilter
   (`hasDoubletCandidate`) und auf dem bereits normalisierten Text, sodass auch
   `Lehrerinnen und Lehrende` zu `Lehrer` wird. `isMascCounterpart` prüft das Paar,
   `isDoubletExcluded` und `singularDoubletOk` die Ausschlussgruppe.

Die Personenwörter liegen in [`content/person-words.js`](content/person-words.js), eine Zeile je Wort mit
Plural und Femininum. Aufgenommen ist nur, wozu das Wiktionary eine weibliche Wortform
nennt – dass ein Wort ein Substantiv ist („Termin“, „Farbe“), genügt nicht.

Die gesamte Ersetzungslogik steckt in [`content/`](content/), nach Aufgaben getrennt
(Überblick in [`content/nogender.js`](content/nogender.js)); das Popup in
[`popup.html`](popup.html)/[`popup.js`](popup.js).

## Entwicklung

Voraussetzung: Node.js ≥ 18.

```bash
npm install        # Dev-Abhängigkeiten (ESLint, web-ext)
npm test           # Testsuite (Node-Test-Runner, ohne Netz/Browser)
npx playwright install chromium   # einmalig: Browser für die Browser-Tests
npm run test:browser   # Browser-Tests in Chromium
npm run lint       # ESLint
npm run lint:ext   # web-ext lint (Manifest-/Store-Prüfung)
npm run build      # signierfertiges ZIP für Firefox unter web-ext-artifacts/
npm run build:chromium   # ZIP für Chrome Web Store und Edge Add-ons
```

Die Testsuite (`test/normalize.test.js`) lädt die Dateien aus `content/` (über
`tools/load-content.js`) und prüft die reine Normalisierungslogik. Die Verarbeitung im
Browser (`content/dom.js`), das Umschalten und das Popup prüfen die Browser-Tests
(`e2e/browser.js`) in Chromium. Auf GitHub laufen beide bei jedem Push.

Die Versionsnummer steht nur in `manifest.json` (Popup und Content-Script lesen sie von
dort) und in `package.json`; ein Test prüft, dass beide übereinstimmen.

### Personenwörter aktualisieren

`person-words.js` wird aus dem offiziellen Datenabzug des Wiktionary erzeugt (rund 270 MB)
und nicht von Hand bearbeitet; Korrekturen gehören ins `LEXICON`, das Vorrang hat.

```bash
curl -O https://dumps.wikimedia.org/dewiktionary/latest/dewiktionary-latest-pages-articles.xml.bz2
bzip2 -dc dewiktionary-latest-pages-articles.xml.bz2 | npm run build:words
```

### Veröffentlichung

Ein Tag `v<Version>` startet den Workflow [`release.yml`](.github/workflows/release.yml): Er
prüft, baut und reicht die Version bei addons.mozilla.org (mit dem passenden
CHANGELOG-Abschnitt als Versionshinweis), bei Microsoft Edge Add-ons und im Chrome Web Store
ein. Die Freigabe erfolgt weiterhin durch die Stores.

1. Version in `manifest.json` und `package.json` erhöhen, Abschnitt in `CHANGELOG.md` ergänzen.
2. Nach dem Merge taggen: `git tag v3.5.1 && git push origin v3.5.1`

Voraussetzung sind die Repository-Secrets `AMO_JWT_ISSUER` und `AMO_JWT_SECRET`
([API-Zugangsdaten](https://addons.mozilla.org/developers/addon/api/key/)) sowie
`EDGE_CLIENT_ID`, `EDGE_API_KEY` und `EDGE_PRODUCT_ID` (Partner Center, Seite „Publish API“
und Übersicht der Erweiterung; der Schlüssel läuft regelmäßig ab) und `CHROME_PUBLISHER_ID`,
`CHROME_ITEM_ID` und `CHROME_SERVICE_ACCOUNT_KEY`
([Dienstkonto](https://developer.chrome.com/docs/webstore/service-accounts)). Die Pakete für Firefox
und Chromium (Chrome, Edge) hängen als Artefakt am Workflow-Lauf.

**Nur ein Store:** auf GitHub unter Actions → Release → „Run workflow“ den Branch `master`
und den Store wählen. Die Vorgabe „Probelauf“ reicht nichts ein und prüft nur den Zugang zum
Chrome Web Store. Ein Tag reicht immer bei allen Stores ein – für eine Version, die schon
einzeln eingereicht wurde, deshalb die übrigen Stores ebenfalls einzeln starten.

### Projektstruktur

```
manifest.json      WebExtension-Manifest (MV3, Firefox und Chromium)
browser-compat.js  Browser-API-Namespace für Chromium
service-worker.js  Chromium-Hintergrundskript-Einstiegspunkt
content/           Content-Scripts – die gesamte Ersetzungslogik
  nogender.js      Einstieg: Einstellungen laden, starten, auf Änderungen reagieren
  settings.js      Einstellungen, Seitenadresse, Debug-Ausgabe
  person-words.js  Personenwörter aus dem Wiktionary (erzeugt)
  lexicon.js       kuratierte Wörterbücher (LEXICON …)
  forms.js         Plural, Singular, Kasus, Komposita, Partizipien
  patterns.js      Erkennungsmuster
  doublets.js      Doppelnennungen
  normalize.js     Umwandlung eines Textes
  dom.js           Verarbeitung der Seite, Observer
background.js      Hintergrundskript – graut das Toolbar-Icon aus, wenn inaktiv
popup.html/.js     Bedienoberfläche (Ein/Aus, Ausschlussliste, Debug)
test/              Testsuite (Node-Test-Runner)
e2e/               Browser-Tests (Playwright, Chromium)
tools/             Hilfsskripte für Personenwörter und Veröffentlichung
icons/             Symbole
_locales/de/       Name und Kurzbeschreibung für Browser und Stores
CHANGELOG.md       Versionshistorie
```

## Datenschutz

- Es werden **keine** personenbezogenen Daten erhoben, gespeichert oder übertragen.
- Einstellungen liegen ausschließlich lokal in `browser.storage.local`.
- Die Erweiterung stellt **keine** Netzanfragen. Alle Wörter und Regeln sind enthalten.
- Berechtigungen: `storage` für Einstellungen, `activeTab` für die Domain des aktuellen
  Tabs im Popup („aktuelle Seite ausschließen“) – nur solange das Popup offen ist.

## Mitwirken

Beiträge sind willkommen. Für den Einstieg eignen sich besonders:

- **Lexikon erweitern**: weitere Personenbezeichnungen in `LEXICON` (`content/lexicon.js`) ergänzen. Wichtig:
  Schlüssel ist immer der **gegenderte Stamm** (ohne End-`e`), z. B. `kolleg` für
  „Kollege"/„Kolleg:innen", nicht `kollege`. Optional: `m` für das Maskulinum, wenn
  `sg` feminin ist (`ärzt`: `sg:"Ärztin"`, `m:"Arzt"`), und `exact: true`, wenn der
  Stamm nicht als Kompositum-Kopf gelten darf (`zeug` – sonst wäre „Fahrzeug“ eine Person).

Bitte vor einem Pull Request `npm test` und `npm run lint` ausführen und neue Fälle
mit Tests absichern.

### Bekannte Einschränkungen

- **Kasus-Erkennung nur teilweise**: Erkannt wird der **Dativ Plural** bei eindeutigen
  Auslösern (Dativ-Präpositionen, `den` + Plural). **Nicht** behandelt werden
  Wechselpräpositionen (`in`/`an`/`auf` …, mehrdeutig Dativ/Akkusativ), verbregierter
  Dativ (`hilft den …:innen`), Dativ Singular und Genitiv – dort bleibt es beim
  Nominativ. In Aufzählungen erhält nur das erste Glied direkt nach dem Auslöser den
  Dativ (`von Lehrern, Schüler und Eltern`).
- **Artikel-Kongruenz nur am Satzanfang**: Der feminine Artikel wird nur an das
  Maskulinum angepasst, wenn er **großgeschrieben** direkt vor der Singularform steht
  (`Die Kolleg:in` → `Der Kollege`). Kleingeschrieben mitten im Satz (`die Kolleg:in`,
  mehrdeutig Nom./Akk.) bleibt der Artikel unverändert; ein dazwischenstehendes Adjektiv
  (`Die neue Kolleg:in`) wird nicht mitdekliniert.
- **`mensch`/`frau` → `man`**: nur kleingeschrieben und nicht nach einem Determinativ
  (`jeder mensch`, `meine frau` bleiben). Nach einem Adjektiv (`junge frau`) kann das
  Substantiv in durchgängig kleingeschriebenen Texten noch fälschlich ersetzt werden.
- **Formen mit Leerzeichen am Marker** (`Maurer: innen`, `Kund :innen`) werden nur auf
  Seiten aus `SPACED_MARKER_DOMAINS` (samt Subdomains) aufgelöst, sonst bleiben sie
  wegen zu vieler Falschtreffer stehen. Die Liste steht im Code, nicht im Popup.
- **Personenbeleg**: Formen mit Leerzeichen (auf den gelisteten Seiten) und großem „I“
  nach `/` (`Maurer/Innen`) brauchen einen Beleg: Lexikon, Personenwörter oder dasselbe Wort
  kompakt gegendert auf derselben Seite. Steht ein unbekanntes Wort allein, bleibt es stehen.
- **Pluralregeln** sind Faustregeln für Wörter, die weder im Lexikon noch in den
  Personenwörtern stehen; seltene Ausnahmen können falsch gebeugt werden.
- **Doppelnennungen** werden nur innerhalb eines Textknotens erkannt; verteilt sich eine
  über mehrere HTML-Elemente (`<a>Bürgerinnen</a> und Bürger`), bleibt sie stehen. Paare
  aus verschiedenen Wörtern (`Prinzessinnen und Prinzen`, `Kauffrauen und Kaufmänner`) und
  Personalpronomen (`er oder sie`, `ihr bzw. sein`) werden nicht gekürzt. Steht vor einer
  Aufzählung keine bekannte Personengruppe, entsteht eine Aufzählung ohne „und"
  (`Apotheker, Ärztinnen und Ärzte` → `Apotheker, Ärzte`).

## Lizenz

[GNU General Public License v3.0 oder später](LICENSE) (GPL-3.0-or-later). Ausgenommen ist
`person-words.js`: Die Wortliste steht unter
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).

## Danksagung

Die Personenwörter stammen aus dem [deutschsprachigen Wiktionary](https://de.wiktionary.org),
dessen Inhalte unter [CC BY-SA](https://creativecommons.org/licenses/by-sa/4.0/) stehen.
