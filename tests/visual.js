/* Optional visual check in a real browser. Not part of `npm test`.
 * Setup:  npm i -D playwright && npx playwright install chromium
 * Run:    node tests/visual.js [outputDir]
 * Renders each screen at 360px wide in light and dark, saves screenshots, and fails on
 * horizontal overflow, JavaScript errors, or long app names that clip without an ellipsis. */
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const URL = 'file://' + path.join(__dirname, '..', 'www', 'index.html');
const OUT = process.argv[2] || path.join(__dirname, 'screenshots');
fs.mkdirSync(OUT, { recursive: true });
const now = Date.now();
const mk = (pkg, name, category, extra) => Object.assign({ pkg, name, category, summary: name + ' helps you with things you do every day.', developer: 'Dev Co', url: '', icon: '', rating: '4.5', bestAt: 'Being reliable', features: ['Fast sync', 'Offline mode'], tags: [], fav: false, aiGuess: false, note: '', added: now }, extra || {});
const APPS = [
  mk('a.spotify', 'Spotify: Music and Podcasts', 'Music', { fav: true, tags: ['daily'], added: now - 1 }),
  mk('a.notion', 'Notion: Notes, Tasks, AI', 'Productivity', { fav: true, tags: ['work'], added: now - 2 }),
  mk('a.duo', 'Duolingo', 'Education', { added: now - 3 }),
  mk('a.long', 'A Very Long Application Name That Should Truncate Nicely In The Row', 'Productivity', { added: now - 4 }),
  mk('a.coupon', 'Zave', 'Coupon Finder', { added: now - 5 }),
  mk('a.price', 'PriceTrack', 'Price Tracker', { added: now - 6 }),
  mk('a.weather', 'Weatherly', 'Weather', { added: now - 7 })
];

(async () => {
  const browser = await chromium.launch();
  const problems = [];
  for (const scheme of ['light', 'dark']) {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, colorScheme: scheme });
    const page = await ctx.newPage();
    page.on('pageerror', e => problems.push(scheme + ': JS error: ' + e.message));
    await page.addInitScript(a => localStorage.setItem('appshelf.v2.apps', JSON.stringify(a)), APPS);
    await page.goto(URL); await page.waitForTimeout(300);
    const shot = async name => {
      const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
      if (o.sw > o.cw) problems.push(`${scheme}/${name}: horizontal overflow (${o.sw} > ${o.cw})`);
      await page.screenshot({ path: path.join(OUT, `${scheme}-${name}.png`) });
    };
    await shot('home');
    const groupCards = await page.evaluate(() => document.querySelectorAll('.grid [data-group]').length);
    if (groupCards === 0) problems.push(`${scheme}/home: no group cards rendered`);
    if (groupCards > 9) problems.push(`${scheme}/home: too many group cards (${groupCards}), taxonomy is not collapsing categories`);
    await page.evaluate(() => show('list', { mode: 'group', value: 'Shopping & Finance' })); await page.waitForTimeout(100);
    await shot('group');
    await page.evaluate(() => show('list', { mode: 'category', value: 'Productivity' })); await page.waitForTimeout(100);
    await shot('list');
    const clipped = await page.evaluate(() => [...document.querySelectorAll('.row-main .t > span')].filter(s => s.scrollWidth > s.clientWidth && getComputedStyle(s).textOverflow !== 'ellipsis').length);
    if (clipped) problems.push(`${scheme}/list: ${clipped} app name(s) clip without an ellipsis`);
    await page.evaluate(() => { nav.from = 'home'; nav.appPkg = 'a.spotify'; show('detail'); }); await page.waitForTimeout(100); await shot('detail');
    await page.evaluate(() => show('stats')); await page.waitForTimeout(100); await shot('stats');
    await page.evaluate(() => show('home')); await page.click('#btnAdd'); await page.waitForTimeout(250); await shot('add');
    await page.evaluate(() => closeSheets()); await page.click('#btnSettings'); await page.waitForTimeout(250); await shot('settings');
    await page.evaluate(() => closeSheets());
    // Batch 1 additions: illustrated group icons on, then back to Home
    await page.evaluate(() => { settings.icons = true; saveSettings(); render(); }); await page.waitForTimeout(150); await shot('home-icons');
    const iconSvgs = await page.evaluate(() => document.querySelectorAll('.grid .badge svg').length);
    if (iconSvgs === 0) problems.push(`${scheme}/home-icons: icons setting on, but no icons rendered`);
    await page.evaluate(() => { settings.icons = false; saveSettings(); });
    // Compact list view
    await page.evaluate(() => { settings.compact = true; saveSettings(); show('list', { mode: 'all' }); }); await page.waitForTimeout(100); await shot('list-compact');
    await page.evaluate(() => { settings.compact = false; saveSettings(); });
    await page.evaluate(() => show('home'));
    await page.evaluate(() => { queue = [{ pkg: 'q.app', url: '', name: 'Spotify', developer: '', icon: '', rating: '', summary: 'Stream songs.', bestAt: '', features: [], suggested: 'Music', aiGuess: false }]; nextInQueue(); });
    await page.waitForTimeout(400); await shot('quiz');
    await ctx.close();
  }
  await browser.close();
  console.log(problems.length ? problems.join('\n') : 'visual check passed: no overflow, no JS errors, no clipped names');
  process.exit(problems.length ? 1 : 0);
})();
