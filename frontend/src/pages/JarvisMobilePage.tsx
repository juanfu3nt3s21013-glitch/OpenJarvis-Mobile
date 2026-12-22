import { useEffect, useMemo, useState } from 'react';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Bell, CalendarClock, Check, ChevronLeft, CircleHelp, Mic, MessageCircle, Newspaper, PhoneCall, Settings, ShieldCheck, Sparkles, Wifi, X } from 'lucide-react';
import { ChatPage } from './ChatPage';
import { useAppStore } from '../lib/store';
import { checkHealth } from '../lib/api';
import './jarvis-mobile.css';

type Tab = 'home' | 'chat' | 'reminders' | 'settings';
type Reminder = { id: number; text: string; at: string };
const NEWS_ID = 88001;
const REMINDERS_KEY = 'jarvis-mobile-reminders';
const NEWS_KEY = 'jarvis-mobile-news-enabled';
const NEWS_TIME_KEY = 'jarvis-mobile-news-time';

function readReminders(): Reminder[] {
  try { return JSON.parse(localStorage.getItem(REMINDERS_KEY) || '[]') as Reminder[]; }
  catch { return []; }
}

function requestPrompt(prompt: string) {
  window.dispatchEvent(new CustomEvent('jarvis:prefill', { detail: prompt }));
}

async function ensureNotificationPermission() {
  let permission = await LocalNotifications.checkPermissions();
  if (permission.display !== 'granted') permission = await LocalNotifications.requestPermissions();
  if (permission.display !== 'granted') throw new Error('Please allow notifications for JARVIS in Android settings.');
  await LocalNotifications.createChannel({
    id: 'jarvis-reminders', name: 'JARVIS reminders',
    description: 'Reminders and scheduled news briefings', importance: 5,
    vibration: true, lights: true, lightColor: '#48d9ff',
  });
}

export function JarvisMobilePage() {
  const [tab, setTab] = useState<Tab>('home');
  const [reminders, setReminders] = useState<Reminder[]>(readReminders);
  const [reminderText, setReminderText] = useState('');
  const [reminderAt, setReminderAt] = useState(() => {
    const d = new Date(Date.now() + 60 * 60 * 1000);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  });
  const [newsTime, setNewsTime] = useState(() => localStorage.getItem(NEWS_TIME_KEY) || '08:00');
  const [newsEnabled, setNewsEnabled] = useState(() => localStorage.getItem(NEWS_KEY) === 'true');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [apiUrl, setApiUrl] = useState(() => useAppStore.getState().settings.apiUrl || '');
  const [apiKey, setApiKey] = useState(() => useAppStore.getState().settings.apiKey || '');
  const [connection, setConnection] = useState('not checked');
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const voiceEnabled = Boolean(settings.voiceOutputEnabled && settings.voiceAutoplay);
  const upcoming = useMemo(() => [...reminders].sort((a, b) => a.at.localeCompare(b.at)), [reminders]);

  useEffect(() => {
    let remove: (() => void) | undefined;
    void LocalNotifications.addListener('localNotificationActionPerformed', (action) => {
      const extra = action.notification.extra as { kind?: string; text?: string } | undefined;
      if (extra?.kind === 'news') {
        setTab('chat');
        window.setTimeout(() => requestPrompt('Give me a concise, up-to-date briefing of the latest important news today. Search for current headlines, explain why they matter, include source links, and speak the briefing aloud.'), 500);
      } else if (extra?.kind === 'reminder') {
        setTab('reminders');
        if (extra.text && 'speechSynthesis' in window) {
          window.speechSynthesis.cancel();
          window.speechSynthesis.speak(new SpeechSynthesisUtterance(`Reminder. ${extra.text}`));
        }
      }
    }).then((handle) => { remove = () => { void handle.remove(); }; });
    return () => remove?.();
  }, []);

  const openNews = () => {
    setTab('chat');
    window.setTimeout(() => requestPrompt('Give me a concise, up-to-date briefing of the latest important news today. Search for current headlines, explain why they matter, include source links, and speak the briefing aloud.'), 350);
  };

  const addReminder = async () => {
    const text = reminderText.trim();
    const at = new Date(reminderAt);
    if (!text || Number.isNaN(at.getTime()) || at.getTime() <= Date.now()) {
      setNotice('Add a reminder and choose a future time.'); return;
    }
    setBusy(true); setNotice('');
    try {
      await ensureNotificationPermission();
      const id = Math.floor(Date.now() % 2_000_000_000) || 1;
      await LocalNotifications.schedule({ notifications: [{
        id, title: 'JARVIS reminder', body: text,
        schedule: { at }, channelId: 'jarvis-reminders',
        extra: { kind: 'reminder', text },
      }] });
      const next = [...reminders, { id, text, at: at.toISOString() }];
      setReminders(next); localStorage.setItem(REMINDERS_KEY, JSON.stringify(next));
      setReminderText(''); setNotice('reminder scheduled');
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Could not schedule reminder.'); }
    finally { setBusy(false); }
  };

  const removeReminder = async (item: Reminder) => {
    try { await LocalNotifications.cancel({ notifications: [{ id: item.id }] }); } catch { /* already delivered */ }
    const next = reminders.filter((r) => r.id !== item.id);
    setReminders(next); localStorage.setItem(REMINDERS_KEY, JSON.stringify(next));
  };

  const saveNewsSchedule = async () => {
    setBusy(true); setNotice('');
    try {
      await ensureNotificationPermission();
      await LocalNotifications.cancel({ notifications: [{ id: NEWS_ID }] });
      const [hour, minute] = newsTime.split(':').map(Number);
      await LocalNotifications.schedule({ notifications: [{
        id: NEWS_ID, title: 'Your JARVIS news briefing is ready',
        body: 'Tap to hear a fresh briefing of today’s headlines.',
        schedule: { on: { hour, minute }, every: 'day' },
        channelId: 'jarvis-reminders', extra: { kind: 'news' },
      }] });
      setNewsEnabled(true); localStorage.setItem(NEWS_KEY, 'true'); localStorage.setItem(NEWS_TIME_KEY, newsTime);
      setNotice(`daily news briefing set for ${newsTime}`);
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Could not schedule news briefing.'); }
    finally { setBusy(false); }
  };

  const disableNews = async () => {
    try { await LocalNotifications.cancel({ notifications: [{ id: NEWS_ID }] }); } catch { /* no pending item */ }
    setNewsEnabled(false); localStorage.setItem(NEWS_KEY, 'false'); setNotice('daily news briefing turned off');
  };

  const testConnection = async () => {
    setBusy(true); setConnection('checking…'); setNotice('');
    updateSettings({ apiUrl: apiUrl.trim().replace(/\/$/, ''), apiKey: apiKey.trim() });
    window.setTimeout(async () => {
      try { const ok = await checkHealth(); setConnection(ok ? 'connected' : 'not reachable'); }
      catch { setConnection('not reachable'); }
      setBusy(false);
    }, 150);
  };

  const enableVoice = () => updateSettings({ voiceOutputEnabled: !voiceEnabled, voiceAutoplay: !voiceEnabled });

  return (
    <main className="jarvis-mobile">
      <header className="jm-topbar">
        <div className="jm-brand"><span className="jm-brand-mark"><Sparkles size={17}/></span><div><strong>JARVIS</strong><small>PERSONAL AI SYSTEM</small></div></div>
        <span className="jm-live"><i/> SYSTEM {connection === 'connected' ? 'ONLINE' : 'READY'}</span>
      </header>

      {tab === 'home' && <section className="jm-home">
        <div className="jm-greeting"><span>PERSONAL ASSISTANT</span><h1>good {new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 18 ? 'afternoon' : 'evening'}</h1><p>what can i take care of?</p></div>
        <button className="jm-orb-button" onClick={() => setTab('chat')} aria-label="Open JARVIS voice assistant">
          <span className="jm-orb-ring ring-one"/><span className="jm-orb-ring ring-two"/><span className="jm-orb-core"><Sparkles size={34}/></span>
          <span className="jm-orb-caption">TAP TO TALK</span>
        </button>
        <div className="jm-quick-grid">
          <button className="jm-action-card" onClick={openNews}><span className="jm-action-icon"><Newspaper/></span><b>news briefing</b><small>hear today's headlines</small></button>
          <button className="jm-action-card" onClick={() => setTab('reminders')}><span className="jm-action-icon"><CalendarClock/></span><b>reminders</b><small>{reminders.length} scheduled</small></button>
          <button className="jm-action-card" onClick={() => setTab('chat')}><span className="jm-action-icon"><MessageCircle/></span><b>chat with JARVIS</b><small>ask anything</small></button>
          <button className="jm-action-card" onClick={() => setTab('settings')}><span className="jm-action-icon"><Settings/></span><b>system setup</b><small>connect your AI server</small></button>
        </div>
        <div className="jm-call-note"><PhoneCall size={17}/><span><b>voice call delivery</b><small>requires a configured calling provider. reminders work through Android notifications now.</small></span></div>
      </section>}

      {tab === 'chat' && <section className="jm-chat-view"><div className="jm-subhead"><button onClick={() => setTab('home')}><ChevronLeft size={18}/> home</button><span>JARVIS CONVERSATION</span></div><div className="jm-chat-content"><ChatPage/></div></section>}

      {tab === 'reminders' && <section className="jm-panel-page"><div className="jm-subhead"><button onClick={() => setTab('home')}><ChevronLeft size={18}/> home</button><span>REMINDERS & BRIEFINGS</span></div>
        <div className="jm-section-title"><span>01 / PERSONAL REMINDERS</span><h2>don't forget a thing</h2><p>JARVIS will notify you at the time you choose, even when the app is closed.</p></div>
        <div className="jm-form-card"><label>what should i remind you about?</label><input value={reminderText} onChange={(e) => setReminderText(e.target.value)} placeholder="e.g. pack my school bag"/><label>when should i remind you?</label><input type="datetime-local" value={reminderAt} onChange={(e) => setReminderAt(e.target.value)}/><button className="jm-primary" disabled={busy} onClick={addReminder}><Bell size={17}/> {busy ? 'scheduling…' : 'schedule reminder'}</button></div>
        <div className="jm-section-title jm-section-small"><span>02 / UPCOMING</span><h2>your reminders</h2></div>
        {upcoming.length === 0 ? <div className="jm-empty">no reminders yet — add your first one above</div> : upcoming.map((item) => <div className="jm-reminder-row" key={item.id}><div><b>{item.text}</b><small>{new Date(item.at).toLocaleString()}</small></div><button onClick={() => removeReminder(item)} aria-label="Delete reminder"><X size={17}/></button></div>)}
        <div className="jm-divider"/>
        <div className="jm-section-title"><span>03 / DAILY NEWS</span><h2>your morning briefing</h2><p>At the scheduled time, JARVIS sends a notification. Tap it to open a fresh, spoken news briefing in chat.</p></div>
        <div className="jm-form-card"><label>daily briefing time</label><input type="time" value={newsTime} onChange={(e) => setNewsTime(e.target.value)}/><div className="jm-inline-actions"><button className="jm-primary" disabled={busy} onClick={saveNewsSchedule}><Newspaper size={17}/> set daily news</button>{newsEnabled && <button className="jm-secondary" onClick={disableNews}>turn off</button>}</div>{newsEnabled && <small className="jm-success"><Check size={14}/> daily briefing enabled</small>}</div>
        {notice && <p className="jm-notice">{notice}</p>}
      </section>}

      {tab === 'settings' && <section className="jm-panel-page"><div className="jm-subhead"><button onClick={() => setTab('home')}><ChevronLeft size={18}/> home</button><span>SYSTEM CONFIGURATION</span></div>
        <div className="jm-section-title"><span>01 / AI CONNECTION</span><h2>connect your JARVIS brain</h2><p>OpenJarvis's Python server must be running on a computer or hosted server reachable from your phone. The Android app is the mobile client.</p></div>
        <div className="jm-form-card"><label>OpenJarvis server URL</label><input value={apiUrl} onChange={(e) => setApiUrl(e.target.value)} placeholder="https://your-server.example.com" autoCapitalize="none"/><label>API key (if your server requires one)</label><input value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder="optional" type="password"/><button className="jm-primary" disabled={busy || !apiUrl.trim()} onClick={testConnection}><Wifi size={17}/> test connection</button><small className={connection === 'connected' ? 'jm-success' : 'jm-muted'}>{connection === 'connected' ? '● server connected' : `● ${connection}`}</small></div>
        <div className="jm-form-card jm-setting-row"><div><b>spoken AI replies</b><small>read JARVIS responses aloud when supported by your server</small></div><button className={voiceEnabled ? 'jm-toggle on' : 'jm-toggle'} onClick={enableVoice}>{voiceEnabled ? 'ON' : 'OFF'}</button></div>
        <div className="jm-call-note"><ShieldCheck size={18}/><span><b>phone call delivery isn't connected</b><small>automated outgoing calls need a separate voice provider, a verified caller number, and provider credentials. Android blocks apps from unexpectedly launching calls in the background.</small></span></div>
        <div className="jm-call-note"><CircleHelp size={18}/><span><b>privacy</b><small>your server URL and API key are stored in this app's local settings. only use a trusted HTTPS server and keep your API key private.</small></span></div>
        {notice && <p className="jm-notice">{notice}</p>}
      </section>}

      <nav className="jm-bottom-nav">
        <button className={tab === 'home' ? 'active' : ''} onClick={() => setTab('home')}><Sparkles/><span>home</span></button>
        <button className={tab === 'chat' ? 'active' : ''} onClick={() => setTab('chat')}><MessageCircle/><span>chat</span></button>
        <button className={tab === 'reminders' ? 'active' : ''} onClick={() => setTab('reminders')}><Bell/><span>reminders</span></button>
        <button className={tab === 'settings' ? 'active' : ''} onClick={() => setTab('settings')}><Settings/><span>settings</span></button>
      </nav>
      {notice && tab === 'home' && <div className="jm-toast">{notice}</div>}
    </main>
  );
}
