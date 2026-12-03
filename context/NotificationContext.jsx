import {
  createContext,
  useContext,
  useEffect,
  useState,
  useRef,
  useCallback,
  useMemo,
} from "react";
import { Platform, AppState } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useRouter } from "expo-router";
import * as Notifications from "expo-notifications";
import * as Device from "expo-device";
import { getDeviceId } from "../assets/utils/deviceId";
import Constants from "expo-constants";
import customFetch from "../assets/utils/customFetch";
import { useAuth } from "./AuthContext";
import { useSocketStore } from "./socketStore";
import { useReadyCheckStore } from "./readyCheckStore";
import { useDeepLinkStore } from "./deepLinkStore";
import {
  dbg,
  useDebugMount,
  useProviderRenderCount,
} from "../assets/utils/debugLogger";

const READY_CHECK_PUSH_TYPES = [
  "readyCheckOpened",
  "readyCheckIncomplete",
  "readyCheckTimeChanged",
  "eventScheduleChanged",
];

const NotificationContext = createContext();

const defaultPreferences = {
  eventStatusUpdates: true,
  chatMessages: true,
  eventReminders: true,
  newEventInArea: true,
  mutedChatRooms: [],
  mutedEvents: [],
};

///////////////////////////////////////////////////////////////////////////
//// PUSH NOTIFICATIONS + Preferencje, Context wrapper                 ////
////                                                                   ////
//// ARCHITEKTURA (Messenger/WhatsApp-like):                           ////
//// 1. Rejestracja push tokenu przy logowaniu                         ////
//// 2. Foreground handler - in-app notification (dźwięk z SocketCtx)  ////
//// 3. Background handler - system push notification                  ////
//// 4. Tap handler - nawigacja do odpowiedniego ekranu                ////
//// 5. Preferencje - globalne + per chat/event mute                   ////
//// 6. Token refresh przy każdym starcie aplikacji                    ////
///////////////////////////////////////////////////////////////////////////

// ─────────────────────────────────────────────────
// KONFIGURACJA KANAŁÓW (Android)
// ─────────────────────────────────────────────────

/**
 * Foreground notification handler
 * Gdy aplikacja jest na pierwszym planie, push jest odbierany ale NIE wyświetlany
 * jako system notification (bo mamy in-app notification przez Socket.IO).
 * Wyjątek: jeśli chcemy wyświetlić np. banner - ustawiamy shouldShowAlert.
 */
Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    const type = notification?.request?.content?.data?.type;
    // Ready Check has no global socket, so its pushes must be visible in foreground.
    // Other types stay silent here: in-app notifications are handled by SocketIoContext.
    const isReadyCheckPush = READY_CHECK_PUSH_TYPES.includes(type);
    if (isReadyCheckPush) {
      useReadyCheckStore.getState().fetchActiveReadyChecks();
    }
    return {
      shouldShowAlert: isReadyCheckPush,
      shouldShowBanner: isReadyCheckPush,
      shouldShowList: isReadyCheckPush,
      shouldPlaySound: isReadyCheckPush,
      shouldSetBadge: true,
    };
  },
});

/**
 * Rejestracja kanałów Android
 * Musi być wywołane przed wysyłaniem powiadomień
 */
const setupNotificationChannels = async () => {
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("chat-messages", {
      name: "Wiadomości czatu",
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
    });
    await Notifications.setNotificationChannelAsync("event-updates", {
      name: "Aktualizacje wydarzeń",
      importance: Notifications.AndroidImportance.HIGH,
    });
    await Notifications.setNotificationChannelAsync("friend-requests", {
      name: "Zaproszenia do znajomych",
      importance: Notifications.AndroidImportance.DEFAULT,
    });
    await Notifications.setNotificationChannelAsync("event-reminders", {
      name: "Przypomnienia o wydarzeniach",
      importance: Notifications.AndroidImportance.HIGH,
    });
    await Notifications.setNotificationChannelAsync("ready-checks", {
      name: "Ready Check",
      importance: Notifications.AndroidImportance.HIGH,
    });
  }
};

/**
 * Pobierz Expo Push Token
 * Wymaga fizycznego urządzenia (nie działa na emulatorze iOS)
 */
const getExpoPushToken = async () => {
  if (!Device.isDevice) {
    console.warn("[Push] Push notifications nie działają na emulatorze");
    return null;
  }

  // Sprawdź/poproś o uprawnienia
  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  let finalStatus = existingStatus;

  if (existingStatus !== "granted") {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }

  if (finalStatus !== "granted") {
    console.warn("[Push] Brak uprawnień na powiadomienia push");
    return null;
  }

  // Pobierz token
  const projectId =
    Constants.expoConfig?.extra?.eas?.projectId ||
    Constants.easConfig?.projectId;

  if (!projectId) {
    console.error("[Push] Brak projectId dla Expo Push Token");
    return null;
  }

  const tokenData = await Notifications.getExpoPushTokenAsync({ projectId });
  return tokenData.data;
};

/**
 * Pobierz unikalny identyfikator urządzenia
 * Używany do mapowania token → device na serwerze
 */

export const NotificationProvider = ({ children }) => {
  dbg("NotificationProvider");
  useDebugMount("NotificationProvider");
  useProviderRenderCount("NotificationProvider");

  const { user, isAuthChecked } = useAuth();
  const router = useRouter();
  const [preferences, setPreferences] = useState(null);
  const [loading, setLoading] = useState(true);

  // Push notification state
  const [expoPushToken, setExpoPushToken] = useState(null);
  const [pushPermissionStatus, setPushPermissionStatus] = useState(null);

  // Refs
  const notificationResponseListener = useRef();
  const appStateRef = useRef(AppState.currentState);
  const handledNotificationIdRef = useRef(null);

  // ─────────────────────────────────────────────────
  // EFFECT: Setup notification channels (Android)
  // ─────────────────────────────────────────────────
  useEffect(() => {
    setupNotificationChannels();
  }, []);

  // ─────────────────────────────────────────────────
  // EFFECT: Rejestracja push tokenu przy logowaniu
  // ─────────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;

    const registerPushToken = async () => {
      if (!isAuthChecked || !user?.userID) return;

      try {
        const token = await getExpoPushToken();
        if (!token || cancelled) return;

        setExpoPushToken(token);

        // Wyślij token na serwer
        const deviceId = getDeviceId();
        await customFetch.post("/notifications/push-token", {
          token,
          deviceId,
          platform: Platform.OS,
        });

        console.log(
          "[Push] Token zarejestrowany:",
          token.substring(0, 30) + "...",
        );
      } catch (error) {
        if (!cancelled) {
          console.error("[Push] Błąd rejestracji tokenu:", error);
        }
      }
    };

    registerPushToken();

    return () => {
      cancelled = true;
    };
  }, [isAuthChecked, user?.userID]);

  // ─────────────────────────────────────────────────
  // EFFECT: Sprawdź status uprawnień
  // ─────────────────────────────────────────────────
  useEffect(() => {
    const checkPermissions = async () => {
      const { status } = await Notifications.getPermissionsAsync();
      setPushPermissionStatus(status);
    };
    checkPermissions();

    // Sprawdź ponownie gdy app wraca z background (user mógł zmienić w ustawieniach)
    const subscription = AppState.addEventListener("change", (nextAppState) => {
      if (
        appStateRef.current.match(/inactive|background/) &&
        nextAppState === "active"
      ) {
        checkPermissions();
      }
      appStateRef.current = nextAppState;
    });

    return () => subscription.remove();
  }, []);

  // ───────────────────────────────────────────────
  // EFFECT: Listener na tap w powiadomienie
  // Nawigacja do odpowiedniego ekranu
  //
  // UWAGA routing: ścieżki muszą istnieć w app/(auth)/ (v2!):
  //   chat → /(auth)/chat-room?roomId=...   (NIE /(auth)/chat/[roomId])
  //   eventy/notifications → events-dashboard (ekran /notifications nie istnieje)
  // Provider montuje się dopiero wewnątrz AuthLayout (po auth-guard),
  // więc nawigacja nigdy nie trafia na niezalogowanego usera.
  // ───────────────────────────────────────────────
  const resolveNotificationRoute = useCallback((data) => {
    if (
      (data?.type === "readyCheckOpened" ||
        data?.type === "readyCheckTimeChanged") &&
      data?.eventId
    ) {
      return {
        pathname: "/(auth)/ready-check",
        params: { eventId: data.eventId },
      };
    }
    if (data?.type === "readyCheckIncomplete" && data?.eventId) {
      return {
        pathname: "/(auth)/events-managment/edit-event",
        params: { id: data.eventId, tab: "players" },
      };
    }
    if (data?.type === "eventScheduleChanged" && data?.eventId) {
      return { pathname: "/(auth)/single-event", params: { id: data.eventId } };
    }
    if (data?.screen === "chat" && data?.roomId) {
      return {
        pathname: "/(auth)/chat-room",
        params: { roomId: data.roomId },
      };
    }
    if (data?.screen === "friends" || data?.type === "friendRequest") {
      return { pathname: "/(auth)/friends" };
    }
    if (
      data?.type === "eventStatusUpdate" ||
      data?.type === "eventReminder" ||
      data?.screen === "notifications"
    ) {
      // Z eventId prowadzimy prosto do szczegółów wydarzenia
      if (data?.eventId) {
        return {
          pathname: "/(auth)/single-event",
          params: { id: data.eventId },
        };
      }
      return { pathname: "/(auth)/events-managment/events-dashboard" };
    }
    return null;
  }, []);

  const navigateFromNotification = useCallback(
    (response, isColdStart = false) => {
      if (!response) return;
      // Dedupe — cold-start potrafi dostarczyć tę samą odpowiedź
      // przez listener ORAZ getLastNotificationResponseAsync
      const id = response.notification?.request?.identifier;
      if (id && handledNotificationIdRef.current === id) return;
      handledNotificationIdRef.current = id;

      const data = response.notification?.request?.content?.data;
      if (READY_CHECK_PUSH_TYPES.includes(data?.type)) {
        useReadyCheckStore.getState().fetchActiveReadyChecks();
      }
      const route = resolveNotificationRoute(data);
      if (!route) return;

      // Wejście z pusha "konsumuje" powiadomienie in-app dla tego eventu.
      // Ready Check pushes have no in-app entry in the store, so there is nothing to consume.
      if (data?.eventId && !READY_CHECK_PUSH_TYPES.includes(data?.type)) {
        const store = useSocketStore.getState();
        store.markEventAsRead(data.eventId).catch(() => {});
        store.clearInvite(data.eventId);
      }

      // Cold start: dashboard-home opens the route once it is focused
      // (after the post-login replace). App already running: the Stack is
      // mounted, so navigate right away.
      if (isColdStart) {
        useDeepLinkStore.getState().setPendingRoute(route);
        return;
      }

      try {
        router.push(route);
      } catch (error) {
        console.error("[Push] Błąd nawigacji:", error);
      }
    },
    [router, resolveNotificationRoute],
  );

  useEffect(() => {
    // Handler dla tapu w powiadomienie (app w tle)
    notificationResponseListener.current =
      Notifications.addNotificationResponseReceivedListener(
        navigateFromNotification,
      );

    // Cold start — app została URUCHOMIONA przez tap w push.
    // Listener wyżej nie odpala się dla tej odpowiedzi — trzeba ją pobrać ręcznie.
    // Provider montuje się w AuthLayout, więc auth jest już rozstrzygnięty.
    Notifications.getLastNotificationResponseAsync()
      .then((response) => navigateFromNotification(response, true))
      .catch(() => {});

    return () => {
      if (notificationResponseListener.current) {
        notificationResponseListener.current.remove();
      }
    };
  }, [navigateFromNotification]);

  // ─────────────────────────────────────────────────
  // Pobierz preferencje powiadomień przy starcie
  // ─────────────────────────────────────────────────
  useEffect(() => {
    const fetchPreferences = async () => {
      // Nie wykonuj zapytania jeśli user nie jest zalogowany
      if (!isAuthChecked || !user?.userID) {
        setPreferences(defaultPreferences);
        setLoading(false);
        return;
      }

      try {
        const response = await customFetch.get("/notifications/preferences");
        setPreferences(response.data.preferences);

        // Sprawdź AsyncStorage jako backup
        if (!response.data.preferences) {
          const cachedPreferences = await AsyncStorage.getItem(
            "notificationPreferences",
          );
          if (cachedPreferences) {
            setPreferences(JSON.parse(cachedPreferences));
          }
        }
      } catch (error) {
        console.error("Błąd pobierania preferencji powiadomień:", error);

        // Użyj cached lub domyślnych ustawień
        try {
          const cachedPreferences = await AsyncStorage.getItem(
            "notificationPreferences",
          );
          if (cachedPreferences) {
            setPreferences(JSON.parse(cachedPreferences));
          } else {
            setPreferences(defaultPreferences);
          }
        } catch {
          setPreferences(defaultPreferences);
        }
      } finally {
        setLoading(false);
      }
    };

    fetchPreferences();
  }, [isAuthChecked]);

  // Cache preferencje w AsyncStorage
  useEffect(() => {
    const cachePreferences = async () => {
      if (preferences) {
        try {
          await AsyncStorage.setItem(
            "notificationPreferences",
            JSON.stringify(preferences),
          );
        } catch (error) {
          console.error("Błąd cachowania preferencji:", error);
        }
      }
    };

    cachePreferences();
  }, [preferences]);

  // ─────────────────────────────────────────────────
  // Funkcja sprawdzająca czy pokazać powiadomienie
  // ─────────────────────────────────────────────────
  const shouldShowNotification = useCallback(
    (type, chatRoomID = null, eventId = null) => {
      if (!preferences) return false;

      // Sprawdź globalne ustawienia dla typu powiadomienia
      if (!preferences[type]) return false;

      // Sprawdź wyciszone chat rooms
      if (
        type === "chatMessages" &&
        chatRoomID &&
        preferences.mutedChatRooms &&
        preferences.mutedChatRooms.some((room) => {
          const isMuted = room.chatRoomId === chatRoomID;
          const isExpired =
            room.muteExpiresAt && new Date() > new Date(room.muteExpiresAt);
          return isMuted && !isExpired;
        })
      ) {
        return false;
      }

      // Sprawdź wyciszone eventy
      if (
        eventId &&
        preferences.mutedEvents &&
        preferences.mutedEvents.some((event) => event.eventId === eventId)
      ) {
        return false;
      }

      return true;
    },
    [preferences],
  );

  // ─────────────────────────────────────────────────
  // Aktualizuj preferencje
  // ─────────────────────────────────────────────────
  const updatePreferences = useCallback(async (newPreferences) => {
    try {
      const response = await customFetch.put(
        "/notifications/preferences",
        newPreferences,
      );
      setPreferences(response.data.preferences);
      return { success: true, data: response.data };
    } catch (error) {
      console.error("Błąd aktualizacji preferencji:", error);
      return { success: false, error: error.message };
    }
  }, []);

  // Wycisz chat
  const muteChatRoom = useCallback(async (chatRoomId, muteExpiresAt = null) => {
    try {
      const response = await customFetch.post(
        `/notifications/mute-chat/${chatRoomId}`,
        {
          muteExpiresAt,
        },
      );
      setPreferences(response.data.preferences);
      return { success: true };
    } catch (error) {
      console.error("Błąd wyciszania chatu:", error);
      return { success: false, error: error.message };
    }
  }, []);

  // Odcisz chat
  const unmuteChatRoom = useCallback(async (chatRoomId) => {
    try {
      const response = await customFetch.delete(
        `/notifications/mute-chat/${chatRoomId}`,
      );
      setPreferences(response.data.preferences);
      return { success: true };
    } catch (error) {
      console.error("Błąd odciszania chatu:", error);
      return { success: false, error: error.message };
    }
  }, []);

  // Wycisz event
  const muteEvent = useCallback(async (eventId) => {
    try {
      const response = await customFetch.post(
        `/notifications/mute-event/${eventId}`,
      );
      setPreferences(response.data.preferences);
      return { success: true };
    } catch (error) {
      console.error("Błąd wyciszania wydarzenia:", error);
      return { success: false, error: error.message };
    }
  }, []);

  // Odcisz event
  const unmuteEvent = useCallback(async (eventId) => {
    try {
      const response = await customFetch.delete(
        `/notifications/mute-event/${eventId}`,
      );
      setPreferences(response.data.preferences);
      return { success: true };
    } catch (error) {
      console.error("Błąd odciszania wydarzenia:", error);
      return { success: false, error: error.message };
    }
  }, []);
  // ─────────────────────────────────────────────────

  /**
   * Poproś o uprawnienia push (do wywołania z UI np. w ustawieniach)
   */
  const requestPushPermission = useCallback(async () => {
    const { status } = await Notifications.requestPermissionsAsync();
    setPushPermissionStatus(status);
    if (status === "granted") {
      // Zarejestruj token po uzyskaniu uprawnień
      const token = await getExpoPushToken();
      if (token) {
        setExpoPushToken(token);
        const deviceId = getDeviceId();
        await customFetch.post("/notifications/push-token", {
          token,
          deviceId,
          platform: Platform.OS,
        });
      }
    }
    return status;
  }, []);

  /**
   * Wyrejestruj push token (przy wylogowaniu)
   */
  const unregisterPushToken = useCallback(async () => {
    try {
      const deviceId = getDeviceId();
      await customFetch.delete("/notifications/push-token", {
        data: { deviceId },
      });
      setExpoPushToken(null);
    } catch (error) {
      console.error("[Push] Błąd wyrejestrowywania tokenu:", error);
    }
  }, []);

  /**
   * Ustaw badge count (np. łączna liczba nieprzeczytanych)
   */
  const setBadgeCount = useCallback(async (count) => {
    try {
      await Notifications.setBadgeCountAsync(count);
    } catch (error) {
      // Niektóre urządzenia nie obsługują badge
    }
  }, []);

  const notificationContextValue = useMemo(
    () => ({
      // Preferencje (istniejące API)
      preferences,
      setPreferences,
      loading,
      shouldShowNotification,
      updatePreferences,
      muteChatRoom,
      unmuteChatRoom,
      muteEvent,
      unmuteEvent,
      // Push notification (nowe API)
      expoPushToken,
      pushPermissionStatus,
      requestPushPermission,
      unregisterPushToken,
      setBadgeCount,
    }),
    [
      preferences,
      loading,
      shouldShowNotification,
      updatePreferences,
      muteChatRoom,
      unmuteChatRoom,
      muteEvent,
      unmuteEvent,
      expoPushToken,
      pushPermissionStatus,
      requestPushPermission,
      unregisterPushToken,
      setBadgeCount,
    ],
  );

  return (
    <NotificationContext.Provider value={notificationContextValue}>
      {children}
    </NotificationContext.Provider>
  );
};

// Hook ułatwiający korzystanie z contextu
export const useNotification = () => {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error("useNotification must be used within NotificationProvider");
  }
  return context;
};
