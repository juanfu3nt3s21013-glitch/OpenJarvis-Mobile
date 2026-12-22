# JARVIS Android integrations and assistant mode

## Current app-hub behavior

The Android JARVIS screen includes an app hub for Gmail, Google Calendar, Android Messages, YouTube, Instagram, TikTok, Facebook, Discord and Spotify. The **Open** action launches the provider's supported app/deep link or website. The **Setup API** action opens a JARVIS conversation that explains the provider's official integration prerequisites. These app shortcuts do not grant JARVIS access to private account data. The UI intentionally labels API accounts as **not linked** until a real OAuth/API flow is implemented and verified.

## Account integrations: implementation requirements

- **Gmail:** configure a Google Cloud project, OAuth consent screen, Android/web OAuth clients as appropriate, and the narrow Gmail API scopes needed by each feature. Use authorization code + PKCE or the recommended Google Identity authorization flow. Keep refresh tokens on a trusted backend; never embed client secrets in the APK.
- **Google Calendar:** use a separate, incremental consent request for Calendar scopes. Ask only when the user invokes a calendar feature. Store and refresh tokens on the trusted backend.
- **Android Messages/SMS:** use Android's supported SMS intents for user-confirmed composition. Reading/sending SMS or acting as the SMS app requires sensitive permissions and may require the user to grant the default SMS/assistant role. Request only permissions needed for an implemented core feature.
- **YouTube:** use the official YouTube APIs and OAuth scopes. Some publishing/community capabilities have separate availability, quota, and approval requirements.
- **Instagram and Facebook:** use Meta's official APIs. Instagram API access is limited by account type, permissions, app mode/review, and business verification. Do not scrape private sessions or automate the consumer apps.
- **TikTok:** use TikTok's approved developer products and scopes. Publishing, profile, and content access are subject to product eligibility and review.
- **Discord and Spotify:** use their official OAuth/API flows and request only the scopes needed.

## Android default assistant mode

The current build is a Capacitor app with a web-based JARVIS home screen. It is **not yet registered as Android's default assistant**. To request the Android assistant role, the native Android project must implement an eligible assist activity or `VoiceInteractionService`, declare it in the manifest, expose a native role-request action, and handle the user's system approval. A web/PWA shortcut cannot become the system assistant by itself. A true always-listening wake phrase also requires a carefully designed native foreground/voice-interaction service, microphone permission, battery/privacy controls, and device testing.

Android role reference: https://developer.android.com/reference/android/app/role/RoleManager

## Security rules

1. Never ask users to paste passwords, refresh tokens, or client secrets into chat.
2. Use official OAuth consent and least-privilege scopes.
3. Keep provider client secrets and refresh tokens on the trusted backend, encrypted at rest.
4. Provide per-provider disconnect/revoke controls and show the exact permissions granted.
5. Confirm before sending messages, posting content, deleting content, or changing calendar events.
6. Treat a provider as connected only after a successful authorization callback and a verified API request.

## Cost and model choice

App launching itself has no provider fee. Official APIs may have quotas and approval requirements. JARVIS can be configured to use a local model server, but hosting, electricity, data, and API providers may still have costs. This repository's mobile app remains a client; it does not bundle an on-device inference server.
