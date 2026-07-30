# Meta Quest Setup Guide for WebXR Development

## 1. Create a Meta Account

- Visit https://auth.meta.com/
- Click **Create Account**.
- Enter email, password, name, and birthdate.
- Confirm your email address.

> **Why?** A Meta Account is necessary to use and register the Meta Quest device.

## 2. Add Profile to Meta Quest

- Turn on the Meta Quest headset.
- Connect the Quest to your WiFi network.
- Under Settings > Profiles add a new Profil.
- Enter the E-Mail Adress of your created Meta Profile.

## 3. Install Meta Quest App

- Download **Meta Quest App** (formerly Oculus App) from Google Play Store or Apple App Store.
- Install and log in with your new Meta Account.

> **Why?** The app is needed for initial headset setup, WiFi configuration, and Developer Mode activation.

## 4. Register as a Developer

- Go to https://developer.oculus.com/
- Sign in with your Meta Account.
- Go to https://developers.meta.com/horizon/manage/onboarding/
- Verify your account and select Two-factor authentication
- Create a Developer Organization (any name, e.g., "MyXRDevTeam").
- Accept Developer Terms of Service.

> **Why?** Registration unlocks Developer Mode, required for local development and WebXR testing.

## 5. Enable Developer Mode

- Open Meta Quest App on your smartphone.
- Tap **Menu > Devices**.
- Select your connected Quest device.
- Scroll down to **Developer Mode**.
- Toggle **Developer Mode** ON.

> **Why?** Developer Mode allows you to run custom applications, local servers, and test WebXR content.

## 6. Allow USB Debugging

- Connect your Quest headset to a PC via USB cable.
- Wear the headset and confirm the popup: **Allow USB Debugging**.
- (Optional) Select **Always allow from this computer**.

> **Why?** USB Debugging is needed for PC communication, running local WebXR content, and deploying apps.

# Summary Table

| Step                   | Purpose                                          |
| ---------------------- | ------------------------------------------------ |
| Create Meta Account    | Needed to use any Meta hardware                  |
| Install Meta Quest App | Manage, configure, pair headset                  |
| Pair Device            | Connect phone and Quest for control              |
| Register as Developer  | Gain right to enable Developer Mode              |
| Enable Developer Mode  | Unlock full testing and WebXR access             |
| Allow USB Debugging    | Lets your PC talk to Quest for local development |

# Notes

- Developer Mode can be disabled anytime if needed.
- Keep Quest firmware and Meta Quest App up-to-date.
- Pairing and Developer Mode setup only need to be done once per device.
- For WebXR development, ensure local servers are HTTPS or accessed via localhost.