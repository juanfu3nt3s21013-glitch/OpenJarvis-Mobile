# JARVIS: free in-app calls and Alexa

## In-app call experience

The mobile app now has a ringtone-style call screen generated locally by the browser. Tap **start JARVIS call**, hear the ringtone, then answer or decline. Announcement mode uses the device's speech synthesis. Conversation mode opens the existing JARVIS chat. This is an in-app interaction, not a cellular call and not a remote WebRTC call between two devices. Browsers may suspend audio when the app is backgrounded or closed; iOS does not guarantee background ringing for an ordinary web app.

No Twilio account, phone number, paid carrier service, or app-store publishing is required for this in-app experience. The old Twilio endpoint is retained temporarily for backward compatibility but is no longer used by the app UI; remove its legacy routes and environment configuration before a production cleanup release.

## Alexa custom skill

The `integrations/alexa` folder contains a Node 18+ Alexa-hosted/Lambda custom skill adapter and interaction model. It lets an Echo user say **“Alexa, open Open Jarvis”** and then **“ask JARVIS [question]”**. It sends the recognized question to the OpenJARVIS server and reads the response aloud.

### Setup

1. In the Amazon Developer Console, create a **Custom** Alexa skill named OpenJARVIS, choose English (US) or the locale you use, and choose a hosted or AWS Lambda endpoint.
2. Import `integrations/alexa/interaction-model/en-US.json` into the skill's Build > JSON Editor and build the model.
3. Deploy `integrations/alexa/lambda/index.js` with Node.js 18 or newer and install its dependency with `npm install` in that folder. Configure the Lambda environment variables `OPENJARVIS_URL` and `OPENJARVIS_API_KEY`.
4. Set the Alexa skill endpoint to the deployed Lambda ARN and enable the skill for your test account.
5. Keep the OpenJARVIS URL on HTTPS. Use a dedicated, restricted API key if your server supports scoped keys. Never commit the API key or put it in the mobile frontend.

The skill adapter calls `POST /v1/jarvis/alexa/respond` with `X-API-Key`. For no per-request AI API billing, configure `OLLAMA_BASE_URL` on the OpenJARVIS server to point to an Ollama instance reachable from that server, and optionally set `OLLAMA_MODEL` (default `llama3.2`). The Alexa bridge uses Ollama first when configured. If Ollama is not configured, it can fall back to `OPENAI_API_KEY`; OpenAI API usage is separate from ChatGPT and may cost money. Amazon skill/Lambda free-tier limits and regional availability can change, so no cloud-hosted setup can be promised to remain free under every usage level. A self-hosted OpenJARVIS + Ollama setup avoids per-request AI API charges but still needs a reachable HTTPS server and electricity/internet.

### Supported Alexa interaction

- “Alexa, open Open Jarvis”
- “Ask JARVIS what is the weather like?”
- “Ask JARVIS to explain photosynthesis”
- “Alexa, stop”

This is a custom skill, not a native Alexa Smart Home skill. It does not yet control Echo speakers, smart-home devices, or initiate Alexa Drop In / phone calls. It also does not make Alexa and the phone app share a live voice session.

## iPhone and Android

Open the deployed PWA URL in Safari on iPhone or Chrome on Android and use the browser's **Add to Home Screen** option. Microphone, speech recognition, notifications, and background audio vary by browser and operating-system version. HTTPS is required for microphone access in normal browser contexts.
