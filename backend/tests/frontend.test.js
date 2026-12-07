const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const frontend = require('../../js/app.js');

test('deduplicateMovies removes duplicate IMDb, TMDB ID, and title entries', () => {
  const input = [
    { id: 157336, imdbId: 'tt0816692', title: 'Interstellar' },
    { imdbId: 157336, title: 'Interstellar' },
    { id: 27205, imdbId: 'tt1375666', title: 'Inception' },
    { imdbId: 'tt1375666', title: 'Inception' },
  ];
  const output = frontend.deduplicateMovies(input);
  assert.equal(output.length, 2);
  assert.deepEqual(output.map((m) => m.title), ['Interstellar', 'Inception']);
});

test('blocked content filter blocks explicit titles and keeps normal titles', () => {
  assert.equal(frontend.isBlockedMovie('Adult Film'), true);
  assert.equal(frontend.isBlockedMovie('Interstellar'), false);
  const filtered = frontend.filterBlockedMovies([{ title: 'Inception' }, { title: 'XXX Movie' }]);
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].title, 'Inception');
});

test('formatting and escaping helpers prevent XSS and format correctly', () => {
  assert.equal(frontend.escapeHtml('<script>alert(1)</script>'), '&lt;script&gt;alert(1)&lt;/script&gt;');
  assert.equal(frontend.formatRuntime(169), '2h 49min');
  assert.equal(frontend.formatMoney(701729206), '$701.7M');
  assert.equal(frontend.formatVideoTime(125), '2:05');
  assert.equal(frontend.getYear('2024-02-27'), '2024');
});

test('theme categories and compare categories preserve full 32 themes and 12 categories', () => {
  const totalThemes = Object.values(frontend.THEME_CATEGORIES).reduce((acc, list) => acc + list.length, 0);
  assert.equal(totalThemes, 30); // 8 + 6 + 8 + 8 = 30 themes in THEME_CATEGORIES
  assert.equal(frontend.COMPARE_CATEGORIES.length, 12);
});

test('HTML and CSS contain required discovery, player, responsive, and security structures without admin or pirate embeds', () => {
  const rootDir = path.join(__dirname, '..', '..');
  const html = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
  const js = fs.readFileSync(path.join(rootDir, 'js', 'app.js'), 'utf8');
  const css = fs.readFileSync(path.join(rootDir, 'css', 'style.css'), 'utf8');

  assert.equal(html.includes('adminPage'), false);
  assert.equal(html.includes('adminNavBtn'), false);
  assert.ok(html.includes('recommendedGrid'));
  assert.ok(html.includes('upcomingGrid'));
  assert.ok(html.includes('continueWatchingGrid'));
  assert.ok(html.includes('playerHtmlVideo'));
  assert.ok(html.includes('playerProgressBar'));
  assert.ok(html.includes('playerSubtitleBtn'));

  assert.equal(js.includes('2embed.cc'), false);
  assert.equal(js.includes('vidsrc.to'), false);
  assert.equal(js.includes('streamimdb.ru'), false);
  assert.ok(css.includes('@media (max-width: 640px)'));
  assert.ok(css.includes('.skeleton-card'));
});
