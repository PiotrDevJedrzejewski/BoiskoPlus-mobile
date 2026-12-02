import Constants from "expo-constants";
import { Platform, Linking } from "react-native";
import customFetch from "./customFetch";

const VERSION_CHECK_TIMEOUT_MS = 15_000;

const GOOGLE_PLAY_APP_URL = "market://details?id=com.boiskoplusmobile.app";
const GOOGLE_PLAY_WEB_URL =
  "https://play.google.com/store/apps/details?id=com.boiskoplusmobile.app";
const APP_STORE_APP_URL = "itms-apps://apps.apple.com/pl/app/id6768975883";
const APP_STORE_WEB_URL = "https://apps.apple.com/pl/app/boisko/id6768975883";

// Version from app.config.js ("version"), e.g. "2.3.0".
export const getAppVersion = () => {
  return Constants.expoConfig?.version || null;
};

// Compares "major.minor.patch" versions number by number.
// "2.10.0" is correctly treated as newer than "2.9.0".
export const isVersionLower = (version, minimumVersion) => {
  const versionParts = version.split(".").map(Number);
  const minimumParts = minimumVersion.split(".").map(Number);
  const length = Math.max(versionParts.length, minimumParts.length);

  for (let index = 0; index < length; index++) {
    const versionPart = versionParts[index] || 0;
    const minimumPart = minimumParts[index] || 0;

    if (versionPart < minimumPart) {
      return true;
    }
    if (versionPart > minimumPart) {
      return false;
    }
  }

  return false;
};

// Returns the minimum supported app version from the server,
// or null when the server does not enforce one.
export const fetchMinAppVersion = async () => {
  const { data } = await customFetch.get("/health", {
    timeout: VERSION_CHECK_TIMEOUT_MS,
  });

  return data?.minAppVersion || null;
};

// Store app links can fail (e.g. no Play Store on the device),
// so the web version of the store page is used as a fallback.
export const openStorePage = async () => {
  const appUrl =
    Platform.OS === "ios" ? APP_STORE_APP_URL : GOOGLE_PLAY_APP_URL;
  const webUrl =
    Platform.OS === "ios" ? APP_STORE_WEB_URL : GOOGLE_PLAY_WEB_URL;

  try {
    await Linking.openURL(appUrl);
  } catch (error) {
    console.log("[appVersion] Store app link failed, opening web:", error?.message);
    await Linking.openURL(webUrl);
  }
};
