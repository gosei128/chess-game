// Run after npm run build. Uses isolated browser profiles and a disposable SQLite database.
import { chromium } from 'playwright-core';
import express from 'express';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AccountStore } from '../dist/store.js';
import { attachRooms } from '../dist/rooms.js';
import { handleApiRequest, closePresenceStreams } from '../dist/api.js';
import assert from 'node:assert/strict';

const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome', headless: true });
const dir = mkdtempSync(join(tmpdir(), 'arena-browser-'));
let server, store, rooms, port = 0;
async function start() {
  store = new AccountStore(join(dir, 'test.db'));
  const app = express();
  app.use(express.json());
  app.use(async (req,res,next) => { if (!await handleApiRequest(req,res,store,()=>rooms)) next(); });
  app.use(express.static('client/dist'));
  server = app.listen(port, '127.0.0.1');
  rooms = attachRooms(server, store);
  await once(server,'listening');
  port = server.address().port;
}
async function stop() {
  closePresenceStreams();
  await rooms.close();
  store.close();
}
const errors = [];
const pages = [];
const button = (page,name) => page.getByRole('button',{ name }).first();
async function guest() {
  const page = await browser.newPage({ viewport: {width: 1536,height: 960}, reducedMotion:'reduce' });
  pages.push(page);
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(12000);
  await page.goto('http://127.0.0.1:' + port);
  await button(page,/Play as Guest/i).click();
  await page.locator('.pennant-card').first().waitFor();
  return page;
}
async function play(page,from,to) {
  await page.locator('[data-square="'+from+'"][data-interactive]').press('Enter');
  await page.locator('[data-square="'+to+'"][data-target]').press('Enter');
}
async function see(page,square,piece) {
  await page.locator('[aria-label="'+square+' '+piece+'"]').waitFor();
}
async function testSecondShot() {
  const p = await guest();
  // Script Simon's replies so the player can deliberately miss Scholar's Mate.
  await p.route('**/api/matches/bot/move', route => {
    const { ply } = route.request().postDataJSON();
    const move = ({1:'e7e5',3:'b8c6',5:'g8f6',7:'g7g6'})[ply];
    return route.fulfill({json:{ok:true,id:'fixture',move}});
  });
  await p.getByRole('tab',{name:/King Simon/i}).click();
  await button(p,/Single/i).click();
  for (let i=0;i<2 && !await button(p,/Play as White/i).isVisible();i++) {
    await button(p,/Play as (Random|Black)/i).click();
  }
  await button(p,/Challenge King Simon/i).click();
  await play(p,'e2','e4');
  await see(p,'e5','Black p');
  await play(p,'f1','c4');
  await see(p,'c6','Black n');
  await play(p,'d1','h5');
  await see(p,'f6','Black n');
  await play(p,'a2','a3');
  await see(p,'g6','Black p');
  await button(p,/^Resign$/i).click();
  await button(p,/Confirm resignation/i).click();
  const offer = button(p,/Take another shot/i);
  await offer.waitFor();
  const savedGame = async () => {
    const { account } = await (await p.request.get(new URL('/api/auth/me', p.url()).href)).json();
    const { rating, botRating, diamonds, xp, botWinStreak, gamesPlayed } = account;
    const archive = await p.evaluate(() => {
      const key = Object.keys(localStorage).find(k => k.includes('match-archive'));
      return JSON.parse(localStorage.getItem(key));
    });
    assert.equal(archive.length,1);
    assert.equal(archive[0].moves.length,8);
    return { archive, rating, botRating, diamonds, xp, botWinStreak, gamesPlayed };
  };
  const before = await savedGame();
  await offer.click();
  const shot = p.getByRole('dialog',{name:'Second Shot'});
  await play(shot,'h5','h4');
  await button(shot,/Try again/).click();
  await play(shot,'h5','f7');
  await shot.getByText('Qxf7#').waitFor();
  await shot.getByText('a3',{exact:true}).waitFor();
  await button(shot,/Back to result/).click();
  await offer.click();
  await button(shot,/Show finish/).click();
  await shot.getByText('Qxf7#').waitFor();
  await button(shot,/Rematch/).click();
  await see(p,'e2','White p');
  assert.deepEqual(await savedGame(),before);
  const counts = await p.evaluate(() => ['completed','eligible','opened','attempted','solved','revealed','rematched']
    .map(event => Number(localStorage.getItem('arcade-chess:second-shot:on:' + event))));
  assert.deepEqual(counts,[1,1,1,1,1,1,1]);
  console.log('Second Shot retry, solution, reveal, rematch and unchanged record passed');
  await p.evaluate(() => {
    window.Worker = class extends Worker {
      constructor(url,options) {
        if (String(url).includes('secondShot.worker-')) {
          window.shotBlocked = true;
          throw new Error('Simulated worker load failure');
        }
        super(url,options);
      }
    };
  });
  await play(p,'e2','e4');
  await see(p,'e5','Black p');
  await button(p,/^Resign$/i).click();
  await button(p,/Confirm resignation/i).click();
  await p.waitForFunction(() => window.shotBlocked);
  await button(p,/Review match/i).waitFor();
  await button(p,/Rematch/i).click();
  await see(p,'e2','White p');
  console.log('Rematch after blocked worker passed');
}

async function testAcademyEntrance() {
  const p = await guest();
  await p.emulateMedia({ reducedMotion: 'no-preference' });
  const learn = button(p, /^Learn$/i);
  const clouds = p.locator('.academy-clouds');
  const back = button(p, /Back to game/i);
  const { promise, resolve } = Promise.withResolvers();
  await p.route('**/learn/journey.svg', async route => {
    await promise;
    await route.continue();
  });
  try {
    await learn.click();
    await p.locator('.academy').waitFor();
    assert.equal(await clouds.getAttribute('data-phase'), 'covered');
    assert.equal(await p.locator('.app-shell[inert]').count(), 1);
  } finally {
    resolve();
  }
  await p.locator('.academy-clouds[data-phase="opening"]').waitFor();
  await clouds.waitFor({ state: 'detached' });
  await back.click();
  await p.setViewportSize({ width: 390, height: 844 });
  await p.emulateMedia({ reducedMotion: 'reduce' });
  await learn.click();
  await back.waitFor();
  assert.equal(await clouds.count(), 0);
  assert.equal(await p.locator('.app-shell[inert]').count(), 0);
  console.log('Academy delayed map reveal and reduced-motion navigation passed');
}

try {
  await start();
  const a = await guest(), b = await guest();
  await a.getByRole('tab',{name:/Friend.*Invite/i}).click();
  await button(a,/Play a Friend/i).click();
  const code = (await a.locator('[aria-label^="Copy room code"]').getAttribute('aria-label')).split(' ').at(-1);
  await b.getByLabel('Friend room code').fill(code);
  await b.getByLabel('Friend room code').press('Enter');
  await play(a,'e2','e4');
  await see(b,'e4','White p');
  await play(b,'e7','e5');
  await see(a,'e5','Black p');
  await a.reload();
  await see(a,'e5','Black p');
  console.log('Both guests joined, moved and recovered on reload');
  await a.context().setOffline(true);
  for (const socket of rooms.io.sockets.sockets.values()) {
    if (socket.data.seat === 0) socket.conn.close();
  }
  await b.getByText(/Reconnecting|Opponent offline/i).first().waitFor();
  await a.context().setOffline(false);
  await play(a,'g1','f3');
  await see(b,'f3','White n');
  console.log('Offline and reconnect passed');
  await stop();
  await start();
  await play(b,'b8','c6');
  await see(a,'c6','Black n');
  await button(b,/^Resign$/i).click();
  await button(b,/Confirm resignation/i).click();
  await button(a,/Rematch|Next round/i).waitFor();
  await button(b,/Rematch|Next round/i).waitFor();
  assert.equal(store.rooms.load(Date.now()).length,1);
  const state = JSON.parse(store.rooms.load(Date.now())[0].snapshot).state;
  assert.equal(state.moves.length,4);
  for (const id of state.playerIds) assert.equal(store.getRecentMatches(id).length,1);
  await testSecondShot();
  await testAcademyEntrance();
  assert.deepEqual(errors,[]);
  console.log('Restart, resignation and one result per player passed');
} catch (error) {
  for (const page of pages.slice(-1)) console.error((await page.locator('body').innerText()).slice(0,540));
  console.error(errors);
  throw error;
} finally {
  await browser.close();
  await stop();
  rmSync(dir,{recursive:true,force:true});
}
