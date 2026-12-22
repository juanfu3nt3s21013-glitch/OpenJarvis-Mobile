# OpenJarvis Android app

This folder documents the Android packaging layer for the existing OpenJarvis frontend. The original Python backend, inference engines, agents, and desktop app remain unchanged.

## How it works

- The Android app packages the existing React frontend in a Capacitor native Android shell.
- The OpenJarvis Python API and inference engine still run on a separate computer or server. They are not bundled into the Android APK.
- On first launch, open **Settings** and set the API URL to the HTTPS address of your running OpenJarvis server. If the server uses `OPENJARVIS_API_KEY`, enter that key in the app's API key setting too.
- The phone and server must be able to reach each other. Do not expose an unauthenticated OpenJarvis server directly to the public internet.

## Build an APK

The GitHub Actions workflow at `.github/workflows/android-apk.yml` builds a debug APK on each push to `main` that changes the frontend or mobile packaging files. Open the repository's **Actions** tab, select **Build Android APK**, open the latest successful run, and download the `openjarvis-android-debug-apk` artifact.

A debug APK is suitable for testing and sideloading. Google Play distribution requires a separately configured release signing key and a release build.

## Current scope

This first mobile packaging pass reuses the upstream OpenJarvis chat, agents, dashboard, and settings interface. It does not yet provide a bundled on-device Python/Ollama runtime, background wake-word service, phone-call integration, or a custom floating-orb home screen. Those require additional native Android work and device testing.
