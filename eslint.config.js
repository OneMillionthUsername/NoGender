// SPDX-License-Identifier: GPL-3.0-or-later
// ESLint Flat-Config. Ausführen mit `npm run lint` (benötigt vorher `npm install`).
const js = require("@eslint/js");
const globals = require("globals");

module.exports = [
  js.configs.recommended,

  // Content-Script & Popup laufen im Browser bzw. WebExtension-Kontext.
  {
    files: ["content/**/*.js", "popup.js", "background.js", "browser-compat.js", "service-worker.js"],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: "script",
      globals: {
        ...globals.browser,
        ...globals.webextensions,
        globalThis: "readonly",
        importScripts: "readonly",
      },
    },
    rules: {
      // Mehrere bewusste Fehler-Schlucker (try/catch um optionale Browser-APIs).
      "no-empty": ["error", { allowEmptyCatch: true }],
    },
  },

  // Tests und Konfig laufen unter Node/CommonJS.
  {
    files: ["test/**/*.js", "tools/**/*.js", "eslint.config.js"],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: "commonjs",
      globals: { ...globals.node },
    },
  },

  // Browser-Tests: Node, mit Funktionen, die in der Seite laufen.
  {
    files: ["e2e/**/*.js"],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: "commonjs",
      globals: { ...globals.node, ...globals.browser, chrome: "readonly" },
    },
  },

  {
    ignores: ["icons/", "**/*.zip", "web-ext-artifacts/"],
  },
];
