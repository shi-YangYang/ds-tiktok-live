import { useCallback, useEffect, useRef, useState } from 'react';
import { App } from 'antd';
import { api } from './api.js';
import { watchStage } from './desktop.js';

export const roomOccupied = phase => ['opening','waiting','no_list','watching','login_required','login_ready'].includes(phase);

export function useLiveSettings() {
  const { message } = App.useApp();
  const [snapshot, setSnapshot] = useState(null), [online, setOnline] = useState(false);
  const [source, setSource] = useState('web'), [busy, setBusy] = useState('');
  const [visible, setVisible] = useState(null), [inventory, setInventory] = useState(null);
  const [inventoryBusy, setInventoryBusy] = useState(false), [inventoryError,setInventoryError]=useState(false);
  const working = useRef(''), revision = useRef(0), alive = useRef(true), setupPhase = useRef(null), voiceRequested = useRef(false);
  const refresh = useCallback(async (silent=false) => {
    const id = ++revision.current;
    if(!silent)setInventoryBusy(true);
    try {
      const data = await api.resources();
      if (typeof data.voiceInstalled !== 'boolean' || typeof data.actor !== 'boolean') throw Error();
      if (id === revision.current && alive.current) { setInventory(data);setInventoryError(false); }
    } catch {
      if (id === revision.current && alive.current) {
        setInventory(null);setInventoryError(true);
        message.error({key:'inventory',content:'未能读取资源，请重新检查。'});
      }
    } finally {
      if (id === revision.current && alive.current) setInventoryBusy(false);
    }
  }, [message]);
  useEffect(() => {
    alive.current = true;
    const events = new EventSource('/events');
    let disconnected = false, issue = '';
    const unwatch = watchStage(setVisible);
    const notice = e => { if (typeof e.detail?.message === 'string') message.warning({ key:'desktop',content:e.detail.message }); };
    window.addEventListener('fish-desktop-notice', notice);
    void refresh();
    events.onmessage = event => {
      let next;
      try { next = JSON.parse(event.data); } catch { return; }
      if (!next?.room || !next.voice || !next.brain) return;
      setSnapshot(next); setOnline(true);
      if (disconnected) { message.destroy('offline'); disconnected = false; }
      if (roomOccupied(next.room.phase) && ['web','background'].includes(next.room.mode)) setSource(next.room.mode);
      const phase = next.setup?.phase, before = setupPhase.current;
      if (before !== phase) {
        setupPhase.current = phase;
        if (before && (['failed','ready'].includes(phase)||(before==='installing'&&phase==='idle'))) void refresh();
        if (phase === 'installing') {
          voiceRequested.current = true;
        }
        if (phase === 'ready' && voiceRequested.current) message.success({key:'voice-setup',content:'温柔声库已就绪。'});
        if (phase === 'failed') message.error({key:'voice-setup',content:next.setup.error || '温柔声库未就绪，请重试。'});
        if (phase === 'ready' || phase === 'failed' || phase === 'idle') voiceRequested.current = false;
      }
      const problem = next.problem || (next.room.phase === 'error' && next.room.detail) || '';
      if (problem && problem !== issue) message.error({key:'live-error',content:problem});
      issue = problem;
    };
    events.onerror = () => {
      setOnline(false);
      if (!disconnected) { disconnected = true; message.warning({key:'offline',content:'本机服务已断开，正在重连。'}); }
    };
    return () => {
      alive.current = false; events.close(); unwatch();
      window.removeEventListener('fish-desktop-notice', notice);
    };
  }, [message, refresh]);
  async function run(kind, task) {
    if (!online || working.current) return;
    working.current = kind; setBusy(kind);
    if (kind === 'voice-load') voiceRequested.current = true;
    try { await task(); }
    catch (e) {
      if (kind === 'voice-load') voiceRequested.current = false;
      message.error({key:'action-error',content:e?.message || '操作未完成，请重试。'});
    }
    finally { working.current = ''; if (alive.current) setBusy(''); }
  }
  const voice = snapshot?.voice, brain = snapshot?.brain;
  const ready = !!(online && inventory?.actor && inventory?.voiceInstalled && inventory.browser
    && !['installing','loading','failed'].includes(snapshot?.setup?.phase) && voice?.phase === 'ready' && brain?.phase === 'ready');
  const canTrial = !!(online && snapshot?.room.phase === 'local' && voice?.phase === 'ready' &&
    (brain?.configured || brain?.provider === 'development-preview'));
  return { snapshot, online, source, setSource, busy, run, visible, inventory, inventoryBusy, inventoryError, refresh, ready, canTrial };
}
