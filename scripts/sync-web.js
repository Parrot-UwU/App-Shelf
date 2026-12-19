#!/usr/bin/env node
/* Refreshes the vendored Capacitor web runtime after upgrading @capacitor/core. */
const fs = require('fs');
const path = require('path');
const src = path.join(__dirname, '..', 'node_modules', '@capacitor', 'core', 'dist', 'capacitor.js');
const dst = path.join(__dirname, '..', 'www', 'js', 'vendor', 'capacitor.js');
if (!fs.existsSync(src)) { console.error('Run npm install first.'); process.exit(1); }
fs.copyFileSync(src, dst);
console.log('Updated www/js/vendor/capacitor.js');
