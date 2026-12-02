import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  Modal,
  AppState,
  Platform,
} from "react-native";
import * as Network from "expo-network";
import LottieView from "lottie-react-native";
import { Ionicons } from "@expo/vector-icons";
import { COLORS } from "../constants/colors";
import { useResponsiveScale } from "../assets/utils/scaleUI.UX";
import spinner from "../assets/utils/spinner.json";
import {
  getAppVersion,
  isVersionLower,
  fetchMinAppVersion,
} from "../assets/utils/appVersion";
import UpdateRequiredModal from "./popup/UpdateRequiredModal";

// ─── DEBUG SWITCH ─────────────────────────────────────────────────────────────
// 0 = normalna praca
// 1 = wymuś overlay "brak połączenia" (symulacja offline)
// UWAGA: działa tylko w trybie __DEV__ — w produkcji ignorowane
const DEBUG_FORCE_OFFLINE = 0;
// 0 = normalna praca
// 1 = wymuś ekran "wymagana aktualizacja" (symulacja starej wersji)
// UWAGA: działa tylko w trybie __DEV__ — w produkcji ignorowane
const DEBUG_FORCE_UPDATE = 0;
// ─────────────────────────────────────────────────────────────────────────────

// ─── SERVER PING SWITCH ──────────────────────────────────────────────────────
// false = ping serwera (/health) całkowicie WYŁĄCZONY.
// NetworkGuard wykrywa wtedy tylko brak internetu na poziomie urządzenia
// (Network.addNetworkStateListener + getNetworkStateAsync — zero requestów HTTP).
// Dostępność serwera sygnalizują sockety (socketStore) i błędy customFetch.
const SERVER_PING_ENABLED = false;
// ─────────────────────────────────────────────────────────────────────────────

const PING_INTERVAL_MS = 10_000;
// Server-level ping when ONLINE — detects Render cold-start / server down
// (device-level drops are caught instantly via Network.addNetworkStateListener)
const ONLINE_SERVER_PING_INTERVAL_MS = 60_000;
// Render.com cold-start can take 30-60 s — give it time before declaring unreachable
const PING_TIMEOUT_MS = 35_000;
// Consecutive server-level failures required before showing the overlay
// (guards against Render.com cold-start false positives)
// Device-level disconnect (isConnected=false) always shows the overlay immediately
const SERVER_FAILURES_BEFORE_OFFLINE = 2;

/**
 * NetworkGuard — fullscreen blocking overlay when there's no connection
 * or when the installed app version is no longer supported.
 *
 * Checks three things:
 *   1. Device has network (expo-network)
 *   2. Server is reachable (GET ping to /health, see SERVER_PING_ENABLED)
 *   3. App version >= server minAppVersion (GET /health on start and on
 *      return from background, independent of SERVER_PING_ENABLED)
 *
 * Props:
 *   serverUrl  – base URL to ping (defaults to env / fallback)
 *   children   – app tree rendered underneath
 */
const NetworkGuard = ({ serverUrl, children }) => {
  const ui = useResponsiveScale();
  const styles = useMemo(() => createStyles(ui), [ui]);

  const [isOffline, setIsOffline] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  // 'no_network' | 'server_unreachable' | 'server_error' | null
  const [offlineReason, setOfflineReason] = useState(null);
  const [isUpdateRequired, setIsUpdateRequired] = useState(false);
  const [requiredVersion, setRequiredVersion] = useState(null);

  const intervalRef = useRef(null);
  const onlinePingRef = useRef(null);
  const appStateRef = useRef(AppState.currentState);
  const mountedRef = useRef(true);
  const consecutiveFailuresRef = useRef(0);
  // Android emits network events on every signal-strength change, so logs are
  // printed only when the reported state actually differs from the previous one.
  const lastCheckedStateRef = useRef(null);
  const lastListenerStateRef = useRef(null);
  // Start and AppState resume can trigger the version check at the same time
  const isCheckingVersionRef = useRef(false);

  const appVersion = getAppVersion();

  // isInternetReachable on Android EMULATORS (not real devices) can return null/false
  // even when the emulator has internet — detect via __DEV__ + android only.
  // Physical devices with dev builds should NOT skip this check.
  const isAndroidEmulator = __DEV__ && Platform.OS === "android";

  const pingUrl =
    serverUrl ||
    process.env.EXPO_PUBLIC_SERVER_URL ||
    "https://boiskoplus-backend.onrender.com/api/v1";

  // ─── Core check ──────────────────────────────
  const checkConnection = useCallback(async () => {
    // Debug switch — wymusza offline overlay bez konieczności rozłączania urządzenia
    if (__DEV__ && DEBUG_FORCE_OFFLINE === 1) {
      console.log("[NetworkGuard] DEBUG_FORCE_OFFLINE=1 → symulacja offline");
      if (mountedRef.current) {
        setOfflineReason("no_network");
        setIsOffline(true);
      }
      return false;
    }

    try {
      const networkState = await Network.getNetworkStateAsync();
      const { isConnected, isInternetReachable, type } = networkState;

      const lastChecked = lastCheckedStateRef.current;
      const checkedStateChanged =
        lastChecked === null ||
        lastChecked.isConnected !== isConnected ||
        lastChecked.isInternetReachable !== isInternetReachable ||
        lastChecked.type !== type;

      if (checkedStateChanged) {
        console.log("[NetworkGuard] Network state:", {
          isConnected,
          isInternetReachable,
          type,
        });
        lastCheckedStateRef.current = { isConnected, isInternetReachable, type };
      }

      // On emulators isInternetReachable is often null — treat null as unknown and continue
      const definitivelyOffline =
        isConnected === false ||
        (!isAndroidEmulator && isInternetReachable === false);

      if (definitivelyOffline) {
        consecutiveFailuresRef.current += 1;
        console.log(
          `[NetworkGuard] OFFLINE — no network connection (failure #${consecutiveFailuresRef.current})`,
        );
        // Device-level disconnect: show overlay immediately (no threshold)
        if (mountedRef.current) {
          setOfflineReason("no_network");
          setIsOffline(true);
        }
        return false;
      }

      // Server ping disabled — device-level check is the only source of truth
      if (!SERVER_PING_ENABLED) {
        if (mountedRef.current) {
          consecutiveFailuresRef.current = 0;
          setIsOffline(false);
          setOfflineReason(null);
          setRetryCount(0);
        }
        return true;
      }

      // Device says online (or emulator — unknown) — verify server reachability
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), PING_TIMEOUT_MS);

      try {
        console.log(`[NetworkGuard] Pinging server: ${pingUrl}/health`);
        const res = await fetch(`${pingUrl}/health`, {
          method: "GET",
          signal: controller.signal,
        });
        clearTimeout(timeoutId);

        console.log(`[NetworkGuard] Server responded: ${res.status}`);

        if (mountedRef.current) {
          if (res.ok) {
            consecutiveFailuresRef.current = 0;
            setIsOffline(false);
            setOfflineReason(null);
            setRetryCount(0);
          } else {
            consecutiveFailuresRef.current += 1;
            console.log(
              `[NetworkGuard] Server error (failure #${consecutiveFailuresRef.current})`,
            );
            if (
              consecutiveFailuresRef.current >= SERVER_FAILURES_BEFORE_OFFLINE
            ) {
              setOfflineReason("server_error");
              setIsOffline(true);
            }
          }
        }
        return res.ok;
      } catch (fetchErr) {
        clearTimeout(timeoutId);
        consecutiveFailuresRef.current += 1;
        console.log(
          `[NetworkGuard] Server unreachable (failure #${consecutiveFailuresRef.current}):`,
          fetchErr?.message,
        );
        if (
          mountedRef.current &&
          consecutiveFailuresRef.current >= SERVER_FAILURES_BEFORE_OFFLINE
        ) {
          setOfflineReason("server_unreachable");
          setIsOffline(true);
        }
        return false;
      }
    } catch (err) {
      consecutiveFailuresRef.current += 1;
      console.log(
        `[NetworkGuard] Network check error (failure #${consecutiveFailuresRef.current}):`,
        err?.message,
      );
      if (
        mountedRef.current &&
        consecutiveFailuresRef.current >= SERVER_FAILURES_BEFORE_OFFLINE
      ) {
        setOfflineReason("no_network");
        setIsOffline(true);
      }
      return false;
    }
  }, [pingUrl, isAndroidEmulator]);

  // ─── App version check ──────────────────────
  // Fail-open: if the request fails (e.g. Render cold start), the current
  // state is kept — users are never blocked only because the server is slow.
  const checkAppVersion = useCallback(async () => {
    if (__DEV__ && DEBUG_FORCE_UPDATE === 1) {
      console.log("[NetworkGuard] DEBUG_FORCE_UPDATE=1 → symulacja starej wersji");
      setRequiredVersion("99.0.0");
      setIsUpdateRequired(true);
      return;
    }

    if (!appVersion || isCheckingVersionRef.current) {
      return;
    }

    isCheckingVersionRef.current = true;

    try {
      const minAppVersion = await fetchMinAppVersion();

      if (!mountedRef.current) {
        return;
      }

      if (minAppVersion && isVersionLower(appVersion, minAppVersion)) {
        console.log(
          `[NetworkGuard] Update required: app ${appVersion} < min ${minAppVersion}`,
        );
        setRequiredVersion(minAppVersion);
        setIsUpdateRequired(true);
      } else {
        setIsUpdateRequired(false);
      }
    } catch (err) {
      console.log("[NetworkGuard] Version check failed:", err?.message);
    } finally {
      isCheckingVersionRef.current = false;
    }
  }, [appVersion]);

  // Runs on mount and every time the connection comes back,
  // so a user who started the app offline is still checked.
  useEffect(() => {
    if (!isOffline) {
      checkAppVersion();
    }
  }, [isOffline, checkAppVersion]);

  // ─── Network state listener (device-level: WiFi/airplane mode instant detection) ──
  useEffect(() => {
    const sub = Network.addNetworkStateListener((state) => {
      const { isConnected, isInternetReachable } = state;

      const lastListener = lastListenerStateRef.current;
      const listenerStateChanged =
        lastListener === null ||
        lastListener.isConnected !== isConnected ||
        lastListener.isInternetReachable !== isInternetReachable;

      if (listenerStateChanged) {
        console.log("[NetworkGuard] Network state change:", {
          isConnected,
          isInternetReachable,
        });
        lastListenerStateRef.current = { isConnected, isInternetReachable };
      }

      const definitivelyOffline =
        isConnected === false ||
        (!isAndroidEmulator && isInternetReachable === false);

      if (definitivelyOffline) {
        console.log(
          "[NetworkGuard] Listener: device offline — showing overlay immediately",
        );
        consecutiveFailuresRef.current += 1;
        if (mountedRef.current) {
          setOfflineReason("no_network");
          setIsOffline(true);
        }
      } else {
        // Device is back online — verify server before clearing overlay
        checkConnection();
      }
    });

    return () => sub.remove();
  }, [checkConnection, isAndroidEmulator]);

  // ─── Background server ping when ONLINE (Render cold-start / server down detection) ──
  useEffect(() => {
    if (!SERVER_PING_ENABLED) return;
    if (isOffline) {
      // Offline retry loop takes over — stop the background ping
      if (onlinePingRef.current) {
        clearInterval(onlinePingRef.current);
        onlinePingRef.current = null;
      }
      return;
    }

    onlinePingRef.current = setInterval(() => {
      checkConnection();
    }, ONLINE_SERVER_PING_INTERVAL_MS);

    return () => {
      if (onlinePingRef.current) {
        clearInterval(onlinePingRef.current);
        onlinePingRef.current = null;
      }
    };
  }, [isOffline, checkConnection]);

  // ─── Retry loop (only when offline) ──────────
  useEffect(() => {
    if (!isOffline) {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      return;
    }

    // Immediate first retry
    checkConnection().then((ok) => {
      if (!ok && mountedRef.current) {
        setRetryCount((c) => c + 1);
      }
    });

    intervalRef.current = setInterval(() => {
      checkConnection().then((ok) => {
        if (!ok && mountedRef.current) {
          setRetryCount((c) => c + 1);
        }
      });
    }, PING_INTERVAL_MS);

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [isOffline, checkConnection]);

  // ─── Initial check + AppState listener ───────
  useEffect(() => {
    mountedRef.current = true;
    checkConnection();

    const sub = AppState.addEventListener("change", (next) => {
      const wasBackground =
        appStateRef.current === "background" ||
        appStateRef.current === "inactive";
      appStateRef.current = next;

      if (wasBackground && next === "active") {
        checkConnection().then((ok) => {
          if (ok) {
            checkAppVersion();
          }
        });
      }
    });

    return () => {
      mountedRef.current = false;
      sub.remove();
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      if (onlinePingRef.current) {
        clearInterval(onlinePingRef.current);
        onlinePingRef.current = null;
      }
    };
  }, [checkConnection, checkAppVersion]);

  return (
    <>
      {children}

      <Modal
        visible={isOffline}
        transparent
        animationType="fade"
        statusBarTranslucent
      >
        <View style={styles.overlay}>
          <View style={styles.card}>
            <Ionicons
              name="cloud-offline-outline"
              size={ui.moderateScale(64, 0.35)}
              color={COLORS.secondary}
            />

            <Text style={styles.title}>Brak połączenia</Text>
            <Text style={styles.subtitle}>
              Nie można połączyć się z serwerem.{"\n"}
              Sprawdź swoje połączenie internetowe.
            </Text>

            <LottieView source={spinner} autoPlay loop style={styles.lottie} />

            <Text style={styles.reasonText}>
              {offlineReason === "no_network" &&
                "Urządzenie nie ma połączenia z internetem."}
              {offlineReason === "server_unreachable" &&
                "Serwer jest niedostępny lub przekroczono limit czasu."}
              {offlineReason === "server_error" &&
                "Serwer zwrócił błąd — trwa ponowna próba."}
            </Text>

            <Text style={styles.retryText}>
              Ponawiam próbę połączenia...
              {retryCount > 0 ? ` (${retryCount})` : ""}
            </Text>
          </View>
        </View>
      </Modal>

      {/* Offline screen has priority — the version can't be verified without connection */}
      <UpdateRequiredModal
        visible={isUpdateRequired && !isOffline}
        currentVersion={appVersion}
        requiredVersion={requiredVersion}
      />
    </>
  );
};

const createStyles = (ui) =>
  StyleSheet.create({
    overlay: {
      flex: 1,
      backgroundColor: "rgba(0, 20, 12, 0.95)",
      justifyContent: "center",
      alignItems: "center",
    },
    card: {
      alignItems: "center",
      paddingHorizontal: ui.moderateScale(32, 0.35),
      paddingVertical: ui.verticalScale(40),
    },
    title: {
      fontFamily: "BarlowCondensed-ExtraBold",
      fontSize: ui.moderateScale(22, 0.35),
      color: COLORS.primary,
      marginTop: ui.verticalScale(16),
      textAlign: "center",
    },
    subtitle: {
      fontFamily: "Inter-Regular",
      fontSize: ui.moderateScale(14, 0.35),
      color: COLORS.grayLight,
      marginTop: ui.verticalScale(8),
      textAlign: "center",
      lineHeight: ui.moderateScale(20, 0.35),
    },
    lottie: {
      width: ui.moderateScale(60, 0.35),
      height: ui.moderateScale(60, 0.35),
      marginTop: ui.verticalScale(24),
    },
    reasonText: {
      fontFamily: "Inter-Regular",
      fontSize: ui.moderateScale(12, 0.35),
      color: COLORS.grayLight,
      marginTop: ui.verticalScale(10),
      textAlign: "center",
      lineHeight: ui.moderateScale(18, 0.35),
    },
    retryText: {
      fontFamily: "Inter-Regular",
      fontSize: ui.moderateScale(12, 0.35),
      color: COLORS.gray,
      marginTop: ui.verticalScale(12),
    },
  });

export default NetworkGuard;
