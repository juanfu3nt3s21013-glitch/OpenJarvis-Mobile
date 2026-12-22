# JARVIS phone calling setup

JARVIS supports two explicitly requested call styles:

- `announcement`: Twilio reads the message supplied by the app, then hangs up.
- `conversation`: Twilio uses speech recognition to hear each reply, OpenAI Responses API (`gpt-5-mini` by default) to generate the next answer, and Twilio text-to-speech to speak it. This is a turn-based phone conversation, not a low-latency full-duplex realtime audio stream.

## Safety and account ownership

A parent or guardian should own and configure the Twilio account, purchase/verify the voice-enabled caller number, and approve the one destination phone. Keep the call destination fixed on the server. The mobile app intentionally cannot supply arbitrary numbers. The app only starts a call after the user taps **call my phone**. Calls are rate-limited to one per two minutes and five per hour per approved destination. Provider and carrier charges may apply.

## Server environment

Set these as private environment variables on the OpenJarvis server (never in the Android app, repository, or chat):

```env
TWILIO_ACCOUNT_SID=AC...
TWILIO_AUTH_TOKEN=...
TWILIO_FROM_NUMBER=+1...
JARVIS_CALL_ALLOWED_TO=+1...
JARVIS_PUBLIC_URL=https://your-public-openjarvis-host.example
OPENAI_API_KEY=...
JARVIS_CALL_MODEL=gpt-5-mini
```

`TWILIO_FROM_NUMBER` must be a voice-enabled Twilio number. `JARVIS_CALL_ALLOWED_TO` is the only phone number the server will call (E.164 format). `JARVIS_PUBLIC_URL` must be the externally reachable HTTPS origin for this OpenJarvis deployment, without a trailing slash. Twilio must be able to reach the `/twilio/jarvis/voice` and `/twilio/jarvis/turn` webhook paths on that origin. The OpenJarvis API key should also be enabled for the authenticated `/v1/jarvis/calls` endpoint.

`OPENAI_API_KEY` is required only for conversation mode. The key is used by the server, not sent to the phone. OpenAI API usage is billed separately from ChatGPT subscriptions.

## How it works

1. The app sends an authenticated request to `POST /v1/jarvis/calls` with `mode` and a short message.
2. The server calls only the approved destination using the Twilio Calls API.
3. Twilio requests the signed voice webhook. The server validates `X-Twilio-Signature` before returning TwiML.
4. Announcement mode speaks once and ends. Conversation mode uses Twilio `<Gather input="speech">` for each turn and the OpenAI Responses API to answer.

## Limitations

Conversation is speech-turn based and limited to 20 turns / two hours in this first implementation. Session state is held in server memory, so a server restart or multiple independent workers can interrupt an active conversation. For production multi-worker deployments, move call sessions to shared persistent storage. Scheduled future calls/reminder-triggered calls are not enabled by this endpoint; the current app button places an immediate call after a user tap.

## Testing

1. Deploy the updated OpenJarvis server behind HTTPS and set the private environment variables above.
2. In JARVIS Android Settings, save the server URL and OpenJarvis API key.
3. Ask your parent/guardian to confirm the approved destination and voice-enabled Twilio number.
4. Test **announcement** first, then test **conversation**. Do not place calls to anyone who has not agreed to receive them.
