#!/usr/bin/env node
/**
 * Run after `npx cap add android` (and safe to run again).
 *  1. Copies the App Shelf native plugin and MainActivity into the Android project.
 *  2. Patches AndroidManifest.xml:
 *       - a <queries> block so the app can list launchable apps (no broad permission needed)
 *       - a share intent-filter so Play Store "Share" can send links into App Shelf
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const MARK_QUERIES = '<!-- appshelf:queries -->';
const MARK_SHARE = '<!-- appshelf:share -->';

const QUERIES = `${MARK_QUERIES}
    <queries>
        <intent>
            <action android:name="android.intent.action.MAIN" />
            <category android:name="android.intent.category.LAUNCHER" />
        </intent>
    </queries>

    `;
const SHARE = `
            ${MARK_SHARE}
            <intent-filter>
                <action android:name="android.intent.action.SEND" />
                <category android:name="android.intent.category.DEFAULT" />
                <data android:mimeType="text/plain" />
            </intent-filter>
`;

function patchManifest(xml) {
  const notes = [];
  let out = xml;
  if (!out.includes(MARK_QUERIES)) {
    if (!/<application[\s>]/.test(out)) throw new Error('AndroidManifest.xml has no <application> tag');
    const at = out.search(/<application[\s>]/);
    out = out.slice(0, at) + QUERIES + out.slice(at);
    notes.push('added <queries> block');
  }
  if (!out.includes(MARK_SHARE)) {
    if (!out.includes('</activity>')) throw new Error('AndroidManifest.xml has no <activity> block');
    out = out.replace('</activity>', SHARE + '        </activity>');
    notes.push('added share intent-filter');
  }
  if (!/android:launchMode="singleTask"/.test(out)) notes.push('WARNING: MainActivity is not singleTask, so shares sent while the app is open may open a second window');
  if (!/android\.permission\.INTERNET/.test(out)) notes.push('WARNING: INTERNET permission is missing from the manifest');
  return { xml: out, notes };
}

function readAppId() {
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'capacitor.config.json'), 'utf8'));
  if (!/^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/.test(cfg.appId || '')) throw new Error('capacitor.config.json has an invalid appId');
  return cfg.appId;
}

function main() {
  const appId = readAppId();
  const main = path.join(ROOT, 'android', 'app', 'src', 'main');
  if (!fs.existsSync(main)) {
    console.error('No android/ project found. Run:  npx cap add android');
    process.exit(1);
  }
  const javaDir = path.join(main, 'java', ...appId.split('.'));
  fs.mkdirSync(javaDir, { recursive: true });
  for (const f of ['AppShelfNativePlugin.java', 'MainActivity.java']) {
    const src = fs.readFileSync(path.join(ROOT, 'native', f), 'utf8').replace(/__APP_ID__/g, appId);
    fs.writeFileSync(path.join(javaDir, f), src);
    console.log('installed ' + path.relative(ROOT, path.join(javaDir, f)));
  }
  const mf = path.join(main, 'AndroidManifest.xml');
  const { xml, notes } = patchManifest(fs.readFileSync(mf, 'utf8'));
  fs.writeFileSync(mf, xml);
  console.log('AndroidManifest.xml: ' + (notes.length ? notes.join('; ') : 'already up to date'));
}

module.exports = { patchManifest, MARK_QUERIES, MARK_SHARE };
if (require.main === module) main();
