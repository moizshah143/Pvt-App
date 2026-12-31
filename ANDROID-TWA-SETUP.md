# Android app wrapper (Trusted Web Activity)

## Current status

The web app already has a PWA manifest and service worker. There is no Android/TWA project in this repository yet, and no APK or Play Store bundle has been built.

The intended Android route is a Trusted Web Activity (TWA), generated with Google's Bubblewrap CLI. A TWA opens the verified web app in a full-screen Android activity; it does not convert the website into a fully native Android UI.

## Values that must be confirmed before project generation

- **Production origin:** `https://pvt-app.vercel.app`
- **Manifest URL:** `https://pvt-app.vercel.app/manifest.webmanifest` (verify this path against the final deployed app before initialization)
- **Application ID / package name:** pending owner confirmation. It must be a unique reverse-domain identifier, for example `com.example.pvtapp`; choose carefully because changing it later creates a different Android app.
- **Signing key:** must be generated and stored privately. Never commit the keystore, passwords, or private signing material.
- **SHA-256 signing certificate fingerprint:** available only after the signing certificate is generated. The matching Digital Asset Links file must then be hosted at `https://pvt-app.vercel.app/.well-known/assetlinks.json`.

## Build prerequisites

- Node.js 18 or newer for Bubblewrap CLI.
- JDK 17.
- Android SDK command-line tools / Android Build Tools.
- Bubblewrap CLI installed in a trusted local development environment.

## Safe build sequence

1. Confirm the permanent Android application ID.
2. Generate the signing keystore locally and keep a secure backup. Do not upload it to GitHub or share its password.
3. Initialize the TWA project from the deployed web manifest with Bubblewrap.
4. Review the generated Android project and its `twa-manifest.json`.
5. Build a signed APK for private device testing and an Android App Bundle for a future Play Store release.
6. Obtain the signing certificate SHA-256 fingerprint and publish the matching `assetlinks.json` on the app's HTTPS origin.
7. Verify the domain association and test installation, launch, navigation, back behavior, notifications and file/photo sharing on a real Android device.
8. Only after QA and explicit release approval, publish the Android project and release artifacts.

## Important

- Do not use a guessed certificate fingerprint or publish an incomplete `assetlinks.json`.
- Do not commit `.jks`, `.keystore`, signing passwords, service-account JSON or provider secrets.
- A locally signed APK and the Play App Signing certificate can have different fingerprints. Publish the correct fingerprints for the distribution path being tested.
- Keep the existing PWA usable on iPhone; the Android TWA is an additional Android delivery format, not an iOS package.

## References

- [Android Trusted Web Activity guide](https://developer.android.com/develop/ui/views/layout/webapps/guide-trusted-web-activities)
- [Bubblewrap CLI documentation](https://github.com/GoogleChromeLabs/bubblewrap/blob/main/packages/cli/README.md)
- [Digital Asset Links getting started](https://developers.google.com/digital-asset-links/v1/getting-started)
