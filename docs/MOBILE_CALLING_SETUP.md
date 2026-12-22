# JARVIS Android self-calling and live voice mode

## What “JARVIS calls me” means in this build

The mobile app now uses a JARVIS-originated incoming-call experience on the same Android device. Tap **have JARVIS call me now** in Settings. The app displays an incoming-call screen, plays a ringtone while the app is active, and offers Answer and Decline. Answering opens the JARVIS chat and has the configured assistant greet the user using the existing AI chat pipeline. The user can tap **talk**, speak, and tap **done**; the speech is transcribed by the configured OpenJARVIS speech backend, automatically submitted to the selected chat model, and the assistant response is spoken using the existing TTS pipeline when that service is configured. Tap **end** to finish the session.

This replaces the previous peer-to-peer room-code calling UI. The mobile UI no longer asks another JARVIS device to join a room. The old authenticated WebRTC signaling module remains in the backend for compatibility but is no longer used by the mobile self-call flow.

## Requirements

- Install the Android APK and open JARVIS.
- Configure a reachable OpenJARVIS HTTPS server and API key in Settings.
- Choose an available chat model on the server.
- Enable/ configure speech recognition (`/v1/speech/transcribe`) and text-to-speech (`/v1/speech/synthesize`) on the server for spoken two-way conversation. The app enables spoken assistant replies when the call is answered.
- Allow Android microphone permission and notification permission when prompted.

## Zero-cost boundaries

- This is an in-app voice session with an incoming-call-style screen and ringtone. It does **not** dial the user's cellular phone number or use carrier minutes.
- It does not require Twilio or another paid phone provider. AI inference and speech services still depend on the server/model configuration; hosted providers may charge, while a local model/speech server uses the host device's electricity and internet.
- The current ringtone is generated in the active app UI. It is not a guaranteed full-screen incoming-call notification when the app is closed, force-stopped, or suspended by Android. A reliable background call requires a native Android foreground service/full-screen notification and push delivery; remote push delivery may require a service account/provider.
- This first self-call UI uses tap-to-talk turns: tap **talk**, speak, then tap **done**. JARVIS responds aloud through the existing TTS setting. It is not yet continuous full-duplex listening or an always-listening wake phrase.

## Android default assistant

The APK build also includes a native Capacitor plugin that requests `RoleManager.ROLE_ASSISTANT`, and its main activity advertises `ACTION_ASSIST`. Android still requires the user to approve the system dialog. This role request does not by itself implement a permanent “Hey JARVIS” hotword. A real always-listening wake phrase needs a separate native `VoiceInteractionService`, microphone and background execution design, battery/privacy controls, and device testing.

## Troubleshooting voice

- If JARVIS rings but cannot hear you, check Android microphone permission and the server's speech transcription health.
- If JARVIS hears you but does not speak, check the server's TTS health and make sure voice output is enabled.
- If the assistant does not answer, check the server connection, selected model, and API key.
