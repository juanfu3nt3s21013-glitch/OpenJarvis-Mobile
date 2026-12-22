# OpenJarvis Mobile AI setup

## AI roles

- **Main intelligence:** OpenAI GPT-5 mini (`gpt-5-mini`) is the preferred JARVIS chat model when the connected OpenJarvis server exposes it. The app falls back to another configured chat model if GPT-5 mini is unavailable.
- **Visual perception:** Gemini Flash analyzes a still frame from the camera, a supported screen-share preview, or an uploaded screenshot. JARVIS then passes Gemini's visual notes into the main chat model so the final answer comes from the selected JARVIS brain.
- **Free/local alternatives:** OpenJarvis already supports Google Gemini, Ollama/local models, OpenRouter, DeepSeek, MiniMax and other provider adapters when their corresponding provider is configured. Provider free tiers, model availability and quotas change; there is no unlimited free API access guarantee.

## Server environment

Set provider keys as environment variables on the trusted OpenJarvis server, never in the Android app bundle:

```sh
OPENAI_API_KEY=your_openai_api_key
GEMINI_API_KEY=your_google_ai_studio_key
GEMINI_VISION_MODEL=gemini-2.5-flash
OPENJARVIS_API_KEY=choose_a_long_random_server_key
```

Restart the server after changing environment variables. In the Android app, enter the server's HTTPS URL and the `OPENJARVIS_API_KEY` value in Settings. Keep provider keys on the server only.

**Billing note:** A ChatGPT Free/Plus subscription is not the same as OpenAI API access. `OPENAI_API_KEY` is created and billed separately under OpenAI API billing. Gemini API free-tier quotas may be available for supported models, but they are limited and can change. Gemini Live/continuous video APIs may require paid-tier access; this mobile build uses explicit on-demand image analysis rather than claiming an always-on free live feed.

## Visual sharing behavior

Camera and supported screen previews remain local until the user taps **Analyze this view**. The app then sends one compressed still image to the OpenJarvis server, which calls Gemini server-to-server. Gemini's visual analysis is passed into the JARVIS chat as context. If Android WebView does not support `getDisplayMedia`, use **Upload screenshot / photo** to share a captured screenshot instead. Stop sharing to end the camera/screen stream.

## Android build

The GitHub Actions workflow `.github/workflows/android-apk.yml` builds a debug APK. Debug builds are for personal testing and are not Play Store release-signed builds.


## Phone calling

See [MOBILE_CALLING_SETUP.md](MOBILE_CALLING_SETUP.md) for the optional Twilio announcement and two-way conversation setup. Calls require a parent/guardian-managed voice provider account, a fixed approved destination, and private server-side credentials.
