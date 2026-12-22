# JARVIS Android PWA and live voice calling

## Android browser install

The Android browser now opens the mobile-first JARVIS interface automatically. Open the deployed HTTPS site in Chrome on Android, open the browser menu, and choose **Install app** or **Add to Home screen**. The Vite PWA plugin generates the web app manifest and service worker; the repository includes 192px and 512px icons. This is a browser-installed PWA, not an APK and not a Play Store release.

The app needs a reachable OpenJARVIS server. In JARVIS settings, enter the server HTTPS URL and its API key if authentication is enabled, then test the connection. Keep API keys private.

## Live two-way voice calls

The mobile call feature uses WebRTC audio between two JARVIS devices. The OpenJARVIS server only exchanges call setup messages (offer, answer, and ICE candidates); voice audio is sent peer-to-peer and is not recorded or routed through Twilio.

1. Open JARVIS on the first Android device and go to Settings > Live Voice Link.
2. Tap **Create live call** and share the displayed eight-character code with the other device.
3. On the second device, open the same JARVIS server, enter the code under **Join a call**, and tap **Join live call**.
4. Answer the incoming call and allow microphone access on both devices.
5. Use **Mute microphone** or **End call** as needed.

Both devices must be online and connected to the same reachable HTTPS OpenJARVIS server. The signaling endpoint is `/v1/jarvis/call-signal` and uses the server's existing WebSocket authentication. The signaling room is held in memory, so run one OpenJARVIS server process for this feature; rooms disappear when the server restarts.

### Zero-cost boundaries

- No cellular number, carrier minutes, Twilio, paid calling API, or app-store fee is involved.
- WebRTC uses a public STUN service for direct connection discovery. The call audio does not pass through the JARVIS server when a direct path succeeds.
- This is a live app-to-app call, **not a call to an ordinary phone number**.
- No paid TURN relay is configured. Some mobile carriers, school networks, firewalls, or restrictive NATs may prevent a direct peer-to-peer connection. In that case the call may fail; adding a reliable TURN relay can introduce a cost.
- The server must be reachable from both devices over HTTPS/WSS. Hosting, internet access, electricity, and data usage may still have costs depending on where the server runs. Free hosting tiers are not guaranteed unlimited or permanent.
- The app does not guarantee incoming-call ringing while Chrome is closed or suspended in the background. Android browser and battery settings can pause a PWA.

## Alexa custom skill

The `integrations/alexa` folder contains a custom Alexa skill adapter and interaction model. It is not automatically installed on an Echo. To enable it, create a Custom skill in the Amazon Developer Console, import `integrations/alexa/interaction-model/en-US.json`, deploy `integrations/alexa/lambda/index.js` with Node.js 18+ and `npm install`, set `OPENJARVIS_URL` and `OPENJARVIS_API_KEY` on the adapter, then configure the skill endpoint and enable it for your test account.

For no per-request AI API billing, configure `OLLAMA_BASE_URL` on the OpenJARVIS server to reach an Ollama instance and optionally set `OLLAMA_MODEL` (default `llama3.2`). If Ollama is not configured, the Alexa adapter can fall back to `OPENAI_API_KEY`, which may incur separate API charges. Amazon skill and Lambda free-tier limits can change. This custom skill does not make Alexa and the Android app share the same live voice call and does not provide Alexa Drop In or cellular calling.
