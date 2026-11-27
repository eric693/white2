// 同居能力「每 5 分鐘收成結算」的背景執行緒（worker_threads）。
//
// 為什麼要另開執行緒：better-sqlite3 是同步的，牧場開到十幾萬格的玩家，一句 UPDATE 就要
// 跑好幾百毫秒，再加上 WAL checkpoint 的 fsync，主執行緒的 event loop 每 5 分鐘被卡 1～7 秒
// （2026-11-06 一天 250 次以上），Discord 心跳送不出去、玩家按鈕全變成 Unknown interaction。
// 切片只能在項目之間讓步，救不了單一句很重的 SQL。
//
// 這裡用自己的資料庫連線跑 runDaily(gid, 'hourly')：收成類只寫資料庫、不發通知，
// 不需要 Discord client，所以可以整段搬出主執行緒。主執行緒只等結果。
const { parentPort } = require('worker_threads');
const { runDaily } = require('./partnerskills');
const { logError, db } = require('../../db');

parentPort.on('message', async ({ id, gids }) => {
  const started = Date.now();
  for (const gid of gids) {
    try { await runDaily(gid, 'hourly'); }
    catch (e) { try { logError(gid, '同居能力收成結算失敗：', e.message); } catch {} }
  }
  // 主執行緒已關掉自動 checkpoint（見 db.js），由這裡把 WAL 寫回主檔，不佔 Discord 的 event loop
  try { db.pragma('wal_checkpoint(PASSIVE)'); } catch {}
  parentPort.postMessage({ id, ms: Date.now() - started });
});
