// Manual sign-in in the app-owned browser. Local metadata is a hint for
// opening a background check, not proof that the server accepts the session.
import { chromium } from 'playwright-core';
import { DatabaseSync } from 'node:sqlite';
import { lstatSync, mkdirSync, writeFileSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { findBrowser as installedBrowser } from '../live/room.mjs';
import {showsPlatformGate} from './direct-login-evidence.mjs';
import {localSessionState} from './direct-session-state.mjs';

import {checkAccountPage} from './direct-account-status.mjs';
const owner = 'ds-live/direct-official-profile/v1';
const occupied = '抖音专用浏览器正在使用，请先完成登录或断开。';
const badPath = '专用浏览器目录异常，未打开或删除该目录。';
const denied = '抖音页面要求验证或未开放访问，已停止。';
const closed = '登录窗口已关闭，本机登录资料已保留。';
const stat = path => lstatSync(path, { throwIfNoEntry: false });
const stop = message => Object.assign(new Error(message), { display: true });

export function makeDirectLogin(runtime, {
  launch = (dir, opts) => chromium.launchPersistentContext(dir, opts),
  profileFor, findBrowser = installedBrowser, loginTimeoutMs = 180000, checkTimeoutMs = 20000, accountTimeoutMs = 12000, pollMs = 600
} = {}) {
  const dir = join(runtime, 'direct-official-browser');
  const legacyProfile = join(dir, 'profile'), choice = join(dir, 'consent.json'), guard = join(runtime, 'direct-official.guard.sqlite');
  let current = null;

  function lock() {
    mkdirSync(runtime, { recursive: true, mode: 0o700 });
    if (stat(guard) && !stat(guard).isFile()) throw stop(badPath);
    const db = new DatabaseSync(guard);
    try { db.exec('BEGIN IMMEDIATE'); } catch { db.close(); throw stop(occupied); }
    return db;
  }
  function read() {
    if (!stat(dir)) return false;
    if (!stat(dir).isDirectory() || !stat(choice)?.isFile() || (stat(legacyProfile) && !stat(legacyProfile).isDirectory())) throw stop(badPath);
    let value;
    try { value = JSON.parse(readFileSync(choice, 'utf8')); } catch { throw stop(badPath); }
    if (value.owner !== owner || typeof value.confirmed !== 'boolean') throw stop(badPath);
    return Boolean(stat(legacyProfile) && value.confirmed);
  }
  function mark(confirmed) {
    const tmp = join(dir, randomUUID()+'.tmp');
    try {
      writeFileSync(tmp, JSON.stringify({ owner, confirmed }), { flag: 'wx', mode: 0o600 });
      renameSync(tmp, choice);
    } finally { rmSync(tmp, { force: true }); }
  }
  async function clearProfile() {
    read();
    if (stat(legacyProfile)) await rm(legacyProfile, { recursive: true, force: true, maxRetries: 4, retryDelay: 150 });
  }
  function release(job) {
    if (current !== job) return;
    job.signal?.removeEventListener('abort', job.abort);
    job.db?.close();
    current = null;
  }
  function report(job, phase, detail) {
    try { job.onStatus({ phase, detail }); } catch { /* A view cannot strand the browser lock. */ }
  }
  async function closeBrowser(job) {
    if (job.closing) return job.closing;
    const ctx = job.ctx;
    if (!ctx) return;
    job.ctx = null; // Programmatic close must not be classified as a user dismissal.
    job.closing = ctx.close().finally(() => { job.closing = null; });
    return job.closing;
  }
  const hint='请在专用抖音窗口登录；已登录可点击「我已登录，重新检查」。';
  const hints={
    guest:'抖音要求重新登录。请在专用窗口登录后点击「我已登录，重新检查」。',
    unknown:'未能确认会话：没有收到有效的当前账号回执。若已登录，请点击「我已登录，重新检查」。',
    expired:'本机登录记录已到期。请在专用窗口登录后点击「我已登录，重新检查」。'
  };
  async function open(job, headless, executablePath) {
    const ctx = await launch(job.profile, {
      executablePath, headless, acceptDownloads: false, timeout: 20000,
      viewport: headless ? { width: 1180, height: 800 } : null,
      args: ['--mute-audio', '--no-first-run']
    });
    job.ctx = ctx;
    ctx.once('close', () => {
      if (job.ctx !== ctx) return;
      job.ctx = null;
      if (job.leased) release(job);
      else job.controller.abort();
    });
    job.controller.signal.throwIfAborted();
    const page = ctx.pages()[0] || await ctx.newPage();
    job.interactive=!headless;
    if (!headless) report(job,'login_required',hints[job.previous]||hints[job.saved]||hint);
    const nav = { waitUntil:'domcontentloaded', timeout:Math.min(25000, headless ? checkTimeoutMs : loginTimeoutMs) };
    // Check status through the official site, in the same browser that owns
    // the session. HTTP 200 on a public page is not evidence of a login.
    const visit=async(targetPage,target)=>{
      const res=await targetPage.goto(target,nav);
      if(!res)throw stop('抖音页面没有响应，请检查网络后重试。');
      if(res.status()===401)return 'guest';
      if([403,407,429,451].includes(res.status()))throw stop(denied);
      if(res.status()>=400)throw stop('抖音页面返回 HTTP '+res.status()+'，暂未确认登录状态。');
      if(!['https://www.douyin.com','https://live.douyin.com'].includes(new URL(targetPage.url()).origin))
        throw stop('页面已离开抖音，请重新打开专用登录窗口。');
      if(await targetPage.evaluate(showsPlatformGate))throw stop(denied);
      return 'allowed';
    };
    const inspect=async(p)=>{
      const state=await checkAccountPage(p,visit,{timeoutMs:accountTimeoutMs,signal:job.controller.signal});
      job.controller.signal.throwIfAborted();
      if(state==='denied'||await p.evaluate(showsPlatformGate))throw stop(denied);
      return state;
    };
    if(headless)return inspect(page);
    await visit(page,'https://www.douyin.com/');
    const end=Date.now()+loginTimeoutMs;
    let previousState=job.saved,nextSample=0;
    while(Date.now()<end){
      job.controller.signal.throwIfAborted();
      const manual=job.checkRequested; job.checkRequested=false;
      if(manual||Date.now()>=nextSample){
        nextSample=Date.now()+Math.max(1000,pollMs);
        for(const t of ctx.pages())if(await t.evaluate(showsPlatformGate).catch(()=>false))throw stop(denied);
        const state=localSessionState(job.profile);
        const newMarker=state==='present'&&previousState!=='present';
        previousState=state;
        if(manual||newMarker){
          job.checking=true;
          report(job,'login_required','正在向抖音核验当前账号会话…');
          const probe=await ctx.newPage();let result;
          try{result=await inspect(probe);}finally{await probe.close().catch(()=>{});}
          if(result==='verified')return result;
          report(job,'login_required',hints[result]||hints.unknown);
          job.checking=false;
        }
      }
      await sleep(pollMs,undefined,{signal:job.controller.signal});
    }
    throw stop('本次未确认登录，专用窗口已关闭。登录资料已保留，可再次检查。');
  }
  async function run(job) {
    let result = null, final;
    try {
      job.controller.signal.throwIfAborted();
      job.db = lock();
      // Resolve once per acquisition: the browser used for interactive sign-in
      // must use exactly the same app profile as the later background monitor.
      job.profile=profileFor?profileFor(runtime):legacyProfile;
      const legacy=resolve(job.profile)===resolve(legacyProfile);
      if(!legacy && !['room-profile','creator-browser'].some(name=>resolve(job.profile)===resolve(runtime,name)))throw stop(badPath);
      const previouslyConfirmed=legacy && read();
      if(legacy && !stat(dir)){mkdirSync(dir,{mode:0o700});mark(false);}
      const existing=stat(job.profile);
      if(existing&&!existing.isDirectory())throw stop(badPath);
      const executablePath = findBrowser();
      if (!executablePath) throw stop('未找到 Microsoft Edge 或 Google Chrome。');
      job.saved=localSessionState(job.profile);
      // A previous *visible room* may have authenticated even if local cookie
      // metadata is absent or not readable. Only Douyin can confirm that.
      if (!job.forceInteractive && (job.saved==='present'||previouslyConfirmed||(profileFor&&existing))) {
        const evidence = await open(job, true, executablePath);
        job.controller.signal.throwIfAborted();
        if (evidence === 'verified') { job.leased = true; return job.ctx; }
        // Preserve the dedicated profile. A missing receipt is not an expired session.
        job.previous=evidence;await closeBrowser(job);
      } else if(!existing) {
        mkdirSync(job.profile, { mode: 0o700 });
      }
      job.controller.signal.throwIfAborted();
      await open(job, false, executablePath);
      job.controller.signal.throwIfAborted();
      // Wait for browser profile flush before writing the hint and allowing another click.
      await closeBrowser(job); job.controller.signal.throwIfAborted();
      if(legacy)mark(true);
      final = ['login_ready',profileFor?'抖音已确认当前账号，可继续后台监控。':'抖音已确认当前账号会话有效。点击「重新直连」尝试进入房间。'];
    } catch (e) {
      const cancellation = job.controller.signal.aborted;
      final = cancellation ? ['closed', closed] : ['error', e.display ? e.message : '官方登录页面未能打开，请检查浏览器和网络。'];
      if (!cancellation) result = stop(final[1]);
    } finally {
      if (!job.leased) {
        try { await closeBrowser(job); }
        catch { final = ['error', '关闭或清理专用浏览器失败，请关闭该窗口后重试。']; result = stop(final[1]); }
        finally { release(job); }
        if (final) report(job, ...final);
      }
    }
    if (result) throw result;
    return null;
  }
  function acquire({ onStatus = () => {}, signal, forceInteractive = false } = {}) {
    if (current) return Promise.reject(stop(occupied));
    const job = { controller: new AbortController(), signal, onStatus, forceInteractive, ctx: null, leased: false, db: null };
    current = job;
    job.abort = () => { void cancelJob(job).catch(() => {}); };
    signal?.addEventListener('abort', job.abort, { once: true });
    if (signal?.aborted) job.controller.abort();
    job.result = Promise.resolve().then(() => run(job));
    return job.result;
  }
  async function cancelJob(job) {
    job.controller.abort();
    try { await closeBrowser(job); } finally {
      await job.result?.catch(() => {});
      if (job.leased) release(job);
    }
  }
  const cancel = () => current ? cancelJob(current) : Promise.resolve();
  async function forget() {
    // The shared profile also belongs to visible web monitoring. Never delete it.
    if(profileFor)throw stop('此资料与网页监控共用。要退出账号，请在抖音网页中退出登录。');
    if (current) throw stop(occupied);
    const db = lock();
    try {
      if (stat(dir)) { read(); mark(false); await clearProfile(); }
    } finally { db.close(); }
  }
  function recheck(){
    const job=current;
    if(!job?.interactive||!job.ctx||job.closing||job.leased||job.controller.signal.aborted)return false;
    if(!job.checking){job.checking=true;job.checkRequested=true;report(job,'login_required','正在用刚才的专用窗口重新检查抖音登录状态…');}
    return true;
  }
  return { acquire, cancel, forget, recheck };
}
