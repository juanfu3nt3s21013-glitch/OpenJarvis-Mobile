import { useEffect, useMemo, useRef, useState } from 'react';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Bell, CalendarClock, Camera, Check, ChevronLeft, CircleHelp, Eye, ExternalLink, Link2, MessageCircle, MonitorUp, Newspaper, PhoneCall, Settings, ShieldCheck, Smartphone, Sparkles, Wifi, X } from 'lucide-react';
import { ChatPage } from './ChatPage';
import { useAppStore } from '../lib/store';
import { apiFetch, checkHealth } from '../lib/api';
import './jarvis-mobile.css';

type Tab = 'home' | 'chat' | 'reminders' | 'apps' | 'settings';

interface JarvisAssistantPlugin { requestAssistantRole(): Promise<{ held: boolean }>; }
const NativeJarvisAssistant = registerPlugin<JarvisAssistantPlugin>('JarvisAssistant');
type Reminder = { id: number; text: string; at: string };
const NEWS_ID = 88001;
const REMINDERS_KEY = 'jarvis-mobile-reminders';
const NEWS_KEY = 'jarvis-mobile-news-enabled';
const NEWS_TIME_KEY = 'jarvis-mobile-news-time';

const APP_SHORTCUTS = [
  { id: 'gmail', name: 'Gmail', group: 'Google workspace', symbol: '✉', description: 'Open your inbox and compose mail.', url: 'https://mail.google.com/', api: 'Gmail API · OAuth setup required' },
  { id: 'calendar', name: 'Google Calendar', group: 'Google workspace', symbol: '▦', description: 'Open your schedule and events.', url: 'https://calendar.google.com/', api: 'Calendar API · OAuth setup required' },
  { id: 'messages', name: 'Messages', group: 'Phone', symbol: '▤', description: 'Open the default Android SMS app.', url: 'sms:', api: 'Android SMS permissions and default-handler rules apply' },
  { id: 'youtube', name: 'YouTube', group: 'Social & media', symbol: '▶', description: 'Watch videos and open your channel.', url: 'https://www.youtube.com/', api: 'YouTube API · approved scopes and project required' },
  { id: 'instagram', name: 'Instagram', group: 'Social & media', symbol: '◎', description: 'Open Instagram and your profile.', url: 'https://www.instagram.com/', api: 'Meta API · professional accounts and review may be required' },
  { id: 'tiktok', name: 'TikTok', group: 'Social & media', symbol: '♪', description: 'Open TikTok and your creator profile.', url: 'https://www.tiktok.com/', api: 'TikTok API · approved products and scopes required' },
  { id: 'facebook', name: 'Facebook', group: 'Social & media', symbol: 'f', description: 'Open Facebook and your pages.', url: 'https://www.facebook.com/', api: 'Meta API · permissions and app review may be required' },
  { id: 'discord', name: 'Discord', group: 'More apps', symbol: '◉', description: 'Open your servers and messages.', url: 'https://discord.com/app', api: 'Bot/API setup required for account actions' },
  { id: 'spotify', name: 'Spotify', group: 'More apps', symbol: '♫', description: 'Open music and playlists.', url: 'https://open.spotify.com/', api: 'Spotify OAuth · user consent required' },
] as const;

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
  const [visionStream, setVisionStream] = useState<MediaStream | null>(null);
  const [visionMode, setVisionMode] = useState<'camera' | 'screen' | null>(null);
  const [visionQuestion, setVisionQuestion] = useState('');
  const [visionBusy, setVisionBusy] = useState(false);
  const [visionNotice, setVisionNotice] = useState('');
  const videoRef = useRef<HTMLVideoElement>(null);
  const [busy, setBusy] = useState(false);
  const [apiUrl, setApiUrl] = useState(() => useAppStore.getState().settings.apiUrl || '');
  const [apiKey, setApiKey] = useState(() => useAppStore.getState().settings.apiKey || '');
  const [connection, setConnection] = useState('not checked');
  const [assistantRoleStatus, setAssistantRoleStatus] = useState<'unknown' | 'held' | 'not-held'>('unknown');
  const [callState, setCallState] = useState<'idle' | 'calling' | 'ringing' | 'connecting' | 'connected'>('idle');
  const [callRoom, setCallRoom] = useState('');
  const [joinRoom, setJoinRoom] = useState('');
  const [callMuted, setCallMuted] = useState(false);
  const [callRole, setCallRole] = useState<'host' | 'guest' | null>(null);
  const ringtoneRef = useRef<{ stop: () => void } | null>(null);
  const signalRef = useRef<WebSocket | null>(null);
  const peerRef = useRef<RTCPeerConnection | null>(null);
  const localAudioRef = useRef<MediaStream | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const settings = useAppStore((s) => s.settings);
  const models = useAppStore((s) => s.models);
  const setSelectedModel = useAppStore((s) => s.setSelectedModel);
  const updateSettings = useAppStore((s) => s.updateSettings);

  // Prefer GPT-5 mini for JARVIS reasoning when the connected server exposes it.
  // The server's normal model discovery still falls back to another configured model.
  useEffect(() => {
    if (!settings.defaultModel) {
      updateSettings({ defaultModel: 'gpt-5-mini' });
      if (models.some((model) => model.id === 'gpt-5-mini')) setSelectedModel('gpt-5-mini');
    }
  }, [models, settings.defaultModel, updateSettings, setSelectedModel]);

  useEffect(() => {
    const video = videoRef.current;
    if (video && visionStream) {
      video.srcObject = visionStream;
      void video.play().catch(() => undefined);
    }
    return () => { if (video) video.srcObject = null; };
  }, [visionStream]);

  useEffect(() => () => { visionStream?.getTracks().forEach((track) => track.stop()); }, [visionStream]);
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

  const startVisionShare = async (mode: 'camera' | 'screen') => {
    setVisionNotice('');
    try {
      if (!navigator.mediaDevices) throw new Error('Media sharing is not available in this app environment.');
      let stream: MediaStream;
      if (mode === 'camera') {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
      } else {
        if (!navigator.mediaDevices.getDisplayMedia) throw new Error('Live screen capture is not supported by this Android WebView. Use Upload screenshot below instead.');
        stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      }
      setVisionStream(stream);
      setVisionMode(mode);
      stream.getVideoTracks()[0]?.addEventListener('ended', () => { setVisionStream(null); setVisionMode(null); });
      setVisionNotice(mode === 'camera' ? 'camera preview is on — nothing is sent until you tap analyze' : 'screen preview is on — nothing is sent until you tap analyze');
    } catch (error) {
      setVisionNotice(error instanceof Error ? error.message : 'Could not start media sharing.');
    }
  };

  const stopVisionShare = () => {
    visionStream?.getTracks().forEach((track) => track.stop());
    setVisionStream(null);
    setVisionMode(null);
    setVisionNotice('sharing stopped');
  };

  const sendVisionImage = async (dataUrl: string) => {
    const imageBase64 = dataUrl.split(',')[1];
    if (!imageBase64) throw new Error('Could not read the image.');
    const response = await apiFetch('/v1/jarvis/vision/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image_base64: imageBase64, mime_type: dataUrl.slice(5, dataUrl.indexOf(';')) || 'image/jpeg', question: visionQuestion.trim() || 'Describe the important details visible in this image.' }),
    });
    const result = await response.json().catch(() => ({})) as { analysis?: string; detail?: string };
    if (!response.ok) throw new Error(result.detail || `Gemini vision request failed (${response.status}).`);
    if (!result.analysis) throw new Error('Gemini did not return a visual analysis.');
    setTab('chat');
    window.setTimeout(() => requestPrompt(`Gemini visual analysis of the image I shared:
${result.analysis}

You are my main JARVIS assistant. Use this visual analysis as context and answer my question: ${visionQuestion.trim() || 'Explain what I am showing and what I should know.'}`), 350);
    setVisionNotice('Gemini analyzed the view — ChatGPT/JARVIS is ready to answer.');
  };

  const analyzeCurrentView = async () => {
    const video = videoRef.current;
    if (!video || video.readyState < 2) { setVisionNotice('wait for the camera or screen preview to appear first'); return; }
    setVisionBusy(true); setVisionNotice('sending one still frame to Gemini…');
    try {
      const canvas = document.createElement('canvas');
      canvas.width = Math.min(video.videoWidth || 1280, 1280);
      canvas.height = Math.round(canvas.width * (video.videoHeight || 720) / (video.videoWidth || 1280));
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Could not prepare the image.');
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      await sendVisionImage(canvas.toDataURL('image/jpeg', 0.78));
    } catch (error) { setVisionNotice(error instanceof Error ? error.message : 'Gemini vision failed.'); }
    finally { setVisionBusy(false); }
  };

  const analyzeUploadedImage = async (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) { setVisionNotice('choose an image or screenshot file'); return; }
    setVisionBusy(true); setVisionNotice('sending screenshot to Gemini…');
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Could not read screenshot.'));
        reader.onerror = () => reject(new Error('Could not read screenshot.'));
        reader.readAsDataURL(file);
      });
      await sendVisionImage(dataUrl);
    } catch (error) { setVisionNotice(error instanceof Error ? error.message : 'Gemini vision failed.'); }
    finally { setVisionBusy(false); }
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

  const stopRingtone = () => { ringtoneRef.current?.stop(); ringtoneRef.current = null; };

  const playRingtone = () => {
    const AudioContextClass = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;
    const context = new AudioContextClass();
    let stopped = false;
    let timer = 0;
    const ring = () => {
      if (stopped) return;
      const now = context.currentTime;
      [0, 0.22, 0.95, 1.17].forEach((offset) => {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = 'sine'; oscillator.frequency.value = 880;
        gain.gain.setValueAtTime(0.0001, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.12, now + offset + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.18);
        oscillator.connect(gain); gain.connect(context.destination);
        oscillator.start(now + offset); oscillator.stop(now + offset + 0.2);
      });
    };
    void context.resume(); ring(); timer = window.setInterval(ring, 2600);
    ringtoneRef.current = { stop: () => { stopped = true; window.clearInterval(timer); void context.close(); } };
  };

  const closeLiveCall = (notifyPeer = true) => {
    if (notifyPeer && signalRef.current?.readyState === WebSocket.OPEN) signalRef.current.send(JSON.stringify({ type: 'hangup' }));
    stopRingtone(); signalRef.current?.close(); signalRef.current = null;
    peerRef.current?.close(); peerRef.current = null;
    localAudioRef.current?.getTracks().forEach((track) => track.stop()); localAudioRef.current = null;
    if (remoteAudioRef.current) remoteAudioRef.current.srcObject = null;
    pendingIceRef.current = []; setCallState('idle'); setCallRoom(''); setCallRole(null); setCallMuted(false);
  };

  const callSignalUrl = () => {
    const base = apiUrl.trim().replace(/\/$/, '') || window.location.origin;
    const url = new URL('/v1/jarvis/call-signal', base);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    return url.toString();
  };

  const connectCallSignal = (room: string, role: 'host' | 'guest') => {
    let protocols: string[] | undefined;
    if (apiKey.trim()) {
      const bytes = new TextEncoder().encode(apiKey.trim()); let binary = '';
      bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
      const encoded = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
      protocols = ['openjarvis.auth.v1', `openjarvis.key.b64url.${encoded}`];
    }
    const socket = new WebSocket(callSignalUrl(), protocols); signalRef.current = socket;
    socket.onopen = () => socket.send(JSON.stringify({ type: role === 'host' ? 'create' : 'join', room }));
    socket.onmessage = (event) => {
      let message: { type?: string; detail?: string; candidate?: RTCIceCandidateInit; sdp?: RTCSessionDescriptionInit };
      try { message = JSON.parse(String(event.data)); } catch { return; }
      if (message.type === 'error') { setNotice(message.detail || 'could not connect the call'); closeLiveCall(false); return; }
      if (message.type === 'created') setNotice(`call code ${room} is ready — share it with the other device`);
      if (message.type === 'peer_joined') setNotice('the other device joined — waiting for them to answer');
      if (message.type === 'incoming') { setCallState('ringing'); playRingtone(); }
      if (message.type === 'accept') void beginPeerOffer();
      if (message.type === 'offer' && message.sdp) void answerPeerOffer(message.sdp);
      if (message.type === 'answer' && message.sdp && peerRef.current) {
        void peerRef.current.setRemoteDescription(new RTCSessionDescription(message.sdp)).then(async () => {
          for (const candidate of pendingIceRef.current) await peerRef.current?.addIceCandidate(new RTCIceCandidate(candidate));
          pendingIceRef.current = []; setCallState('connected'); setNotice('live voice connected');
        }).catch(() => setNotice('could not establish the voice connection'));
      }
      if (message.type === 'ice' && message.candidate) {
        if (peerRef.current?.remoteDescription) void peerRef.current.addIceCandidate(new RTCIceCandidate(message.candidate)).catch(() => undefined);
        else pendingIceRef.current.push(message.candidate);
      }
      if (message.type === 'reject') { setNotice('the other device declined the call'); closeLiveCall(false); }
      if (message.type === 'hangup' || message.type === 'peer_left') { setNotice('the other device ended the call'); closeLiveCall(false); }
    };
    socket.onerror = () => setNotice('call signaling failed — check your HTTPS server and API key');
  };

  const ensurePeer = async () => {
    if (peerRef.current) return peerRef.current;
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('microphone access needs a secure HTTPS connection');
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false });
    localAudioRef.current = stream;
    const peer = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
    stream.getTracks().forEach((track) => peer.addTrack(track, stream));
    peer.onicecandidate = (event) => {
      if (event.candidate && signalRef.current?.readyState === WebSocket.OPEN) signalRef.current.send(JSON.stringify({ type: 'ice', candidate: event.candidate.toJSON() }));
    };
    peer.ontrack = (event) => {
      if (remoteAudioRef.current) { remoteAudioRef.current.srcObject = event.streams[0]; void remoteAudioRef.current.play().catch(() => undefined); }
    };
    peer.onconnectionstatechange = () => {
      if (peer.connectionState === 'connected') { setCallState('connected'); setNotice('live voice connected'); }
      if (['failed', 'disconnected'].includes(peer.connectionState)) setNotice('voice connection interrupted — try calling again');
    };
    peerRef.current = peer; return peer;
  };

  const beginPeerOffer = async () => {
    try { setCallState('connecting'); const peer = await ensurePeer(); const offer = await peer.createOffer(); await peer.setLocalDescription(offer); signalRef.current?.send(JSON.stringify({ type: 'offer', sdp: peer.localDescription })); }
    catch (error) { setNotice(error instanceof Error ? error.message : 'could not start microphone'); closeLiveCall(); }
  };

  const answerPeerOffer = async (offer: RTCSessionDescriptionInit) => {
    try {
      setCallState('connecting'); const peer = await ensurePeer(); await peer.setRemoteDescription(new RTCSessionDescription(offer));
      for (const candidate of pendingIceRef.current) await peer.addIceCandidate(new RTCIceCandidate(candidate));
      pendingIceRef.current = []; const answer = await peer.createAnswer(); await peer.setLocalDescription(answer);
      signalRef.current?.send(JSON.stringify({ type: 'answer', sdp: peer.localDescription }));
    } catch (error) { setNotice(error instanceof Error ? error.message : 'could not answer the call'); closeLiveCall(); }
  };

  const startJarvisCall = () => {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const room = Array.from(crypto.getRandomValues(new Uint8Array(8))).map((n) => alphabet[n % alphabet.length]).join('');
    setCallRoom(room); setCallRole('host'); setCallState('calling'); setNotice('creating a private voice room…'); connectCallSignal(room, 'host');
  };
  const joinJarvisCall = () => {
    const room = joinRoom.trim().toUpperCase();
    if (!/^[A-Z0-9]{8}$/.test(room)) { setNotice('enter the 8-character call code'); return; }
    setCallRoom(room); setCallRole('guest'); setCallState('connecting'); setNotice('joining voice room…'); connectCallSignal(room, 'guest');
  };

  const answerJarvisCall = () => { stopRingtone(); setCallState('connecting'); signalRef.current?.send(JSON.stringify({ type: 'accept' })); };
  const declineJarvisCall = () => { signalRef.current?.send(JSON.stringify({ type: 'reject' })); closeLiveCall(false); };
  const toggleCallMute = () => { const next = !callMuted; localAudioRef.current?.getAudioTracks().forEach((track) => { track.enabled = !next; }); setCallMuted(next); };
  useEffect(() => () => { stopRingtone(); signalRef.current?.close(); peerRef.current?.close(); localAudioRef.current?.getTracks().forEach((track) => track.stop()); }, []);

  const enableVoice = () => updateSettings({ voiceOutputEnabled: !voiceEnabled, voiceAutoplay: !voiceEnabled });

  const openAppShortcut = (name: string, url: string) => {
    setNotice(`opening ${name}…`);
    if (url === 'sms:') { window.location.href = url; return; }
    const opened = window.open(url, '_blank', 'noopener,noreferrer');
    if (!opened) window.location.href = url;
  };

  const requestAndroidAssistantRole = async () => {
    if (!Capacitor.isNativePlatform()) {
      setNotice('install the Android app build to request the system assistant role');
      return;
    }
    setBusy(true); setNotice('');
    try {
      const result = await NativeJarvisAssistant.requestAssistantRole();
      setAssistantRoleStatus(result.held ? 'held' : 'not-held');
      setNotice(result.held ? 'JARVIS is now your selected Android assistant' : 'Android did not grant the assistant role');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not request Android assistant access');
    } finally { setBusy(false); }
  };

  const askForIntegrationSetup = (name: string, api: string) => {
    setTab('chat');
    window.setTimeout(() => requestPrompt(`Help me connect ${name} to JARVIS using only its official, secure authorization flow. Current integration status: not connected. Requirements shown in the app: ${api}. Explain one step at a time, never ask me to paste passwords, OAuth tokens, or private API secrets into chat, and clearly tell me which provider developer-console setup is required before claiming it is connected.`), 350);
  };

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
          <button className="jm-action-card" onClick={() => setTab('apps')}><span className="jm-action-icon"><Link2/></span><b>app connections</b><small>Gmail, calendar & socials</small></button>
          <button className="jm-action-card" onClick={() => setTab('settings')}><span className="jm-action-icon"><Settings/></span><b>system setup</b><small>connect your AI server</small></button>
        </div>
        <div className="jm-vision-card">
          <div className="jm-vision-heading"><span><Eye size={16}/> GEMINI VISION</span><small>camera + screen context</small></div>
          {visionStream ? <video ref={videoRef} className="jm-vision-preview" autoPlay muted playsInline/> : <div className="jm-vision-placeholder"><Eye size={24}/><span>share a view with JARVIS</span><small>your image stays on this device until you tap analyze</small></div>}
          <div className="jm-vision-actions">
            <button className="jm-secondary" onClick={() => void startVisionShare('camera')} disabled={visionBusy}><Camera size={16}/> camera</button>
            <button className="jm-secondary" onClick={() => void startVisionShare('screen')} disabled={visionBusy}><MonitorUp size={16}/> screen</button>
            {visionStream && <button className="jm-secondary" onClick={stopVisionShare}>stop</button>}
          </div>
          <input className="jm-vision-question" value={visionQuestion} onChange={(e) => setVisionQuestion(e.target.value)} placeholder="what should JARVIS look for?"/>
          {visionStream && <button className="jm-primary jm-vision-submit" disabled={visionBusy} onClick={() => void analyzeCurrentView()}><Eye size={16}/> {visionBusy ? 'analyzing…' : 'analyze this view'}</button>}
          <label className="jm-upload-shot">upload screenshot / photo<input type="file" accept="image/*" onChange={(e) => void analyzeUploadedImage(e.target.files?.[0])} disabled={visionBusy}/></label>
          {visionNotice && <small className="jm-vision-status">{visionNotice}</small>}
        </div>
        <div className="jm-call-note"><PhoneCall size={17}/><span><b>phone calls</b><small>open system setup to place an announcement call or have a two-way conversation with JARVIS.</small></span></div>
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

      {tab === 'apps' && <section className="jm-panel-page jm-apps-page">
        <div className="jm-subhead"><button onClick={() => setTab('home')}><ChevronLeft size={18}/> home</button><span>CONNECTED ECOSYSTEM</span></div>
        <div className="jm-section-title"><span>01 / YOUR DIGITAL LIFE</span><h2>bring your apps together</h2><p>JARVIS can be your control center. Open an app instantly, then use the setup guide to add official account access when its API is available.</p></div>
        <div className="jm-integration-notice"><ShieldCheck size={18}/><div><b>private by design</b><small>opening an app does not grant JARVIS access to its account. API connections must use the provider's secure sign-in and permission screen. never share your password or access tokens in chat.</small></div></div>
        <div className="jm-integration-summary"><span><b>{APP_SHORTCUTS.length}</b><small>app shortcuts</small></span><span><b>0</b><small>API accounts linked</small></span><span><b>you</b><small>control permissions</small></span></div>
        {(['Google workspace', 'Phone', 'Social & media', 'More apps'] as const).map((group) => <div className="jm-app-group" key={group}>
          <div className="jm-app-group-title">{group}</div>
          <div className="jm-app-grid">{APP_SHORTCUTS.filter((app) => app.group === group).map((app) => <article className="jm-app-card" key={app.id}>
            <div className="jm-app-card-top"><span className="jm-app-symbol">{app.symbol}</span><span className="jm-app-state">NOT LINKED</span></div>
            <b>{app.name}</b><p>{app.description}</p><small>{app.api}</small>
            <div className="jm-app-actions"><button className="jm-secondary" onClick={() => openAppShortcut(app.name, app.url)}><ExternalLink size={14}/> open</button><button className="jm-primary" onClick={() => askForIntegrationSetup(app.name, app.api)}>setup API</button></div>
          </article>)}</div>
        </div>)}
        <div className="jm-assistant-role-card"><div className="jm-app-card-top"><span className="jm-app-symbol"><Smartphone size={20}/></span><span className="jm-app-state">{assistantRoleStatus === 'held' ? 'SYSTEM ROLE ACTIVE' : 'ANDROID SYSTEM ROLE'}</span></div><b>make JARVIS your default assistant</b><p>request Android's assistant role so your phone can launch JARVIS from supported system assistant gestures.</p><button className="jm-primary" onClick={() => void requestAndroidAssistantRole()} disabled={busy}><Smartphone size={15}/> {assistantRoleStatus === 'held' ? 'check assistant access' : 'set as default assistant'}</button><small>Android will show its own approval screen. This does not enable an always-listening “Hey JARVIS” hotword; that needs a separate native voice-interaction service.</small></div>
        <div className="jm-call-note"><ShieldCheck size={18}/><span><b>what actually connects</b><small>Gmail and Calendar need Google OAuth configuration. Messages needs Android permissions and may require the default SMS role. Instagram, Facebook, TikTok and YouTube are limited by each platform's official API, account type, scopes and app review. JARVIS will not pretend an app is linked until authorization is implemented and verified.</small></span></div>
      </section>}

      {tab === 'settings' && <section className="jm-panel-page"><div className="jm-subhead"><button onClick={() => setTab('home')}><ChevronLeft size={18}/> home</button><span>SYSTEM CONFIGURATION</span></div>
        <div className="jm-section-title"><span>01 / AI CONNECTION</span><h2>connect your JARVIS brain</h2><p>OpenJarvis's Python server must be running on a computer or hosted server reachable from your phone. The Android app is the mobile client.</p></div>
        <div className="jm-form-card"><label>OpenJarvis server URL</label><input value={apiUrl} onChange={(e) => setApiUrl(e.target.value)} placeholder="https://your-server.example.com" autoCapitalize="none"/><label>API key (if your server requires one)</label><input value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder="optional" type="password"/><button className="jm-primary" disabled={busy || !apiUrl.trim()} onClick={testConnection}><Wifi size={17}/> test connection</button><small className={connection === 'connected' ? 'jm-success' : 'jm-muted'}>{connection === 'connected' ? '● server connected' : `● ${connection}`}</small></div>
        <div className="jm-call-note"><Sparkles size={18}/><span><b>AI roles</b><small>ChatGPT is the preferred main reasoning model (GPT-5 mini when your server has it). Gemini handles camera and screenshot understanding, then JARVIS uses that visual context to answer. Configure OPENAI_API_KEY and GEMINI_API_KEY on your trusted OpenJarvis server — never paste provider keys into this app or chat.</small></span></div>
        <div className="jm-form-card jm-setting-row"><div><b>spoken AI replies</b><small>read JARVIS responses aloud when supported by your server</small></div><button className={voiceEnabled ? 'jm-toggle on' : 'jm-toggle'} onClick={enableVoice}>{voiceEnabled ? 'ON' : 'OFF'}</button></div>
        <div className="jm-divider"/>
        <div className="jm-section-title"><span>02 / LIVE VOICE LINK</span><h2>live device calling</h2><p>real-time two-way voice between two JARVIS devices. create a code on one device, then join from the other.</p></div>
        <div className="jm-form-card jm-call-form">
          <button className="jm-primary" disabled={callState !== 'idle'} onClick={startJarvisCall}><PhoneCall size={17}/> create live call</button>
          {callRoom && callRole === 'host' && callState !== 'idle' && <div className="jm-call-code"><label>share this call code</label><strong>{callRoom}</strong><button className="jm-secondary" onClick={() => { void navigator.clipboard?.writeText(callRoom).then(() => setNotice('call code copied')).catch(() => setNotice('copy the code manually')); }}>copy code</button></div>}
          <label>join a call</label>
          <input value={joinRoom} onChange={(e) => setJoinRoom(e.target.value.toUpperCase().slice(0, 8))} placeholder="8-character call code" maxLength={8} autoCapitalize="characters" />
          <button className="jm-secondary" disabled={callState !== 'idle'} onClick={joinJarvisCall}><PhoneCall size={16}/> join live call</button>
          {callState === 'connected' && <div className="jm-inline-actions"><button className="jm-secondary" onClick={toggleCallMute}>{callMuted ? 'unmute microphone' : 'mute microphone'}</button><button className="jm-decline" onClick={() => closeLiveCall()}><PhoneCall size={16}/> end call</button></div>}
          <small className="jm-muted">uses peer-to-peer WebRTC audio. no phone number, Twilio, paid calling API, or audio recording.</small>
        </div>
        <div className="jm-call-note"><ShieldCheck size={18}/><span><b>zero calling-service cost</b><small>voice travels directly between devices when the network allows it. this does not call a cellular number. some restrictive networks may block a direct connection because no paid relay is used.</small></span></div>
        <div className="jm-call-note"><CircleHelp size={18}/><span><b>privacy</b><small>your server URL and API key are stored in this app's local settings. only use a trusted HTTPS server and keep your API key private.</small></span></div>
        {notice && <p className="jm-notice">{notice}</p>}
      </section>}

      {callState === 'ringing' && <div className="jm-call-overlay" role="dialog" aria-modal="true" aria-label="Incoming JARVIS voice call"><div className="jm-incoming-card"><span className="jm-incoming-kicker">INCOMING LIVE VOICE CALL</span><div className="jm-incoming-orb"><Sparkles size={38}/></div><h2>J.A.R.V.I.S</h2><p>another device is calling</p><div className="jm-ring-wave">♪  ♪  ♪</div><div className="jm-incoming-actions"><button className="jm-decline" onClick={declineJarvisCall}><PhoneCall size={20}/><span>decline</span></button><button className="jm-answer" onClick={answerJarvisCall}><PhoneCall size={20}/><span>answer</span></button></div></div></div>}
      {callState === 'calling' && <div className="jm-call-overlay"><div className="jm-incoming-card"><span className="jm-incoming-kicker">WAITING FOR DEVICE</span><div className="jm-incoming-orb"><Sparkles size={38}/></div><h2>J.A.R.V.I.S</h2><p>share code {callRoom} with the other device</p><button className="jm-secondary" onClick={() => { void navigator.clipboard?.writeText(callRoom).then(() => setNotice('call code copied')).catch(() => setNotice('copy the code manually')); }}>copy call code</button><button className="jm-decline" onClick={() => closeLiveCall()}>cancel call</button></div></div>}
      {callState === 'connecting' && <div className="jm-call-overlay"><div className="jm-incoming-card"><span className="jm-incoming-kicker">CONNECTING AUDIO</span><div className="jm-incoming-orb"><Sparkles size={38}/></div><h2>J.A.R.V.I.S</h2><p>setting up secure peer-to-peer audio…</p><button className="jm-decline" onClick={() => closeLiveCall()}>cancel</button></div></div>}
      <audio ref={remoteAudioRef} autoPlay playsInline />
      <nav className="jm-bottom-nav">
        <button className={tab === 'home' ? 'active' : ''} onClick={() => setTab('home')}><Sparkles/><span>home</span></button>
        <button className={tab === 'chat' ? 'active' : ''} onClick={() => setTab('chat')}><MessageCircle/><span>chat</span></button>
        <button className={tab === 'reminders' ? 'active' : ''} onClick={() => setTab('reminders')}><Bell/><span>reminders</span></button>
        <button className={tab === 'apps' ? 'active' : ''} onClick={() => setTab('apps')}><Link2/><span>apps</span></button>
        <button className={tab === 'settings' ? 'active' : ''} onClick={() => setTab('settings')}><Settings/><span>settings</span></button>
      </nav>
      {notice && tab === 'home' && <div className="jm-toast">{notice}</div>}
    </main>
  );
}
