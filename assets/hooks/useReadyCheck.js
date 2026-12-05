import { useCallback, useRef, useState } from "react";
import { AppState } from "react-native";
import { useFocusEffect } from "expo-router";
import * as SecureStore from "expo-secure-store";
import io from "socket.io-client";
import customFetch from "../utils/customFetch";
import { useAuth } from "../../context/AuthContext";
import { getSocketUrl, getSocketOptions } from "../../context/SocketIoContext";
import { useSocketStore } from "../../context/socketStore";
import { useReadyCheckStore } from "../../context/readyCheckStore";

// The server marks an invalid session this way (the socket equivalent of HTTP 401).
const isSessionExpiredError = (error) => {
  return error?.data?.type === "SESSION_EXPIRED";
};

export const useReadyCheck = (eventId) => {
  const { handleSessionExpired } = useAuth();

  const [readyCheckState, setReadyCheckState] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);
  const [isLive, setIsLive] = useState(false);
  const [savingReadiness, setSavingReadiness] = useState(false);

  // Every GET and PATCH takes a new id; only the response of the newest request is applied.
  const latestRequestIdRef = useRef(0);

  const applyReadyCheckState = (newState) => {
    setReadyCheckState(newState);
    setNotFound(false);
    setErrorMessage(null);
  };

  const refresh = useCallback(async () => {
    if (!eventId) {
      setLoading(false);
      return;
    }

    latestRequestIdRef.current += 1;
    const requestId = latestRequestIdRef.current;

    try {
      const response = await customFetch.get(`/ready-checks/events/${eventId}`);
      if (requestId !== latestRequestIdRef.current) {
        return;
      }
      applyReadyCheckState(response.data);
    } catch (error) {
      if (requestId !== latestRequestIdRef.current) {
        return;
      }
      // Ready Check is optional - an event without one is a normal case, not an error.
      if (error.response?.status === 404) {
        setNotFound(true);
        setReadyCheckState(null);
        setErrorMessage(null);
      } else {
        setNotFound(false);
        setErrorMessage(
          error.response?.data?.msg || "Nie udało się pobrać przypomnienia",
        );
      }
    }
    setLoading(false);
  }, [eventId]);

  const setReady = useCallback(
    async (ready) => {
      latestRequestIdRef.current += 1;
      const requestId = latestRequestIdRef.current;
      setSavingReadiness(true);

      try {
        const response = await customFetch.patch(
          `/ready-checks/events/${eventId}/me`,
          { ready },
        );
        if (requestId === latestRequestIdRef.current) {
          applyReadyCheckState(response.data);
        }
        // When live, the server echoes readyCheckChanged to this socket too and that handler
        // refreshes the active list - refreshing here as well would double the request.
        if (!isLive) {
          useReadyCheckStore.getState().fetchActiveReadyChecks();
        }
        return { success: true };
      } catch (error) {
        // The state may have changed on the server (e.g. 409 after the start), so reload it.
        refresh();
        return {
          success: false,
          message:
            error.response?.data?.msg || "Nie udało się zapisać gotowości",
        };
      } finally {
        setSavingReadiness(false);
      }
    },
    [eventId, refresh, isLive],
  );

  useFocusEffect(
    useCallback(() => {
      let socket = null;
      let isScreenFocused = true;

      const disconnectSocket = () => {
        if (!socket) {
          return;
        }
        socket.emit("unsubscribe", { eventId });
        socket.removeAllListeners();
        socket.disconnect();
        socket = null;
        setIsLive(false);
      };

      const handleAuthError = () => {
        console.warn("[ReadyCheck] Server auth error — forcing full reconnect");
        // Same recovery as for /chat and /notifications: the global sockets reconnect
        // and report SESSION_EXPIRED if the session is really invalid.
        useSocketStore.getState().forceReconnect();
        // The server closes this socket and socket.io does not reconnect after
        // "io server disconnect", so drop it to let a later focus/resume create a new one.
        disconnectSocket();
      };

      const connectSocket = async () => {
        if (socket || !eventId) {
          return;
        }
        let authToken = null;
        try {
          authToken = await SecureStore.getItemAsync("authToken");
        } catch (error) {
          console.error("[ReadyCheck] Token read error:", error);
        }
        if (!authToken || !isScreenFocused || socket) {
          return;
        }

        socket = io(`${getSocketUrl()}/ready-check`, getSocketOptions());

        socket.on("connect", () => {
          // Subscribe first, then fetch: no change can slip between the read and the join.
          // Needed after every connect, because the server clears rooms on recovery.
          socket.emit("subscribe", { eventId }, (ack) => {
            setIsLive(ack?.success === true);
            refresh();
          });
        });
        socket.on("disconnect", () => setIsLive(false));
        socket.on("connect_error", (error) => {
          console.error("[ReadyCheck] Connection error:", error.message);
          setIsLive(false);
          if (isSessionExpiredError(error)) {
            handleSessionExpired();
          }
        });
        socket.on("authError", handleAuthError);
        socket.on("readyCheckChanged", (payload) => {
          if (String(payload?.eventId) === String(eventId)) {
            refresh();
            useReadyCheckStore.getState().fetchActiveReadyChecks();
          }
        });
      };

      refresh();
      connectSocket();

      const appStateSubscription = AppState.addEventListener(
        "change",
        (nextState) => {
          if (nextState === "active") {
            connectSocket();
          }
          if (nextState === "background") {
            disconnectSocket();
          }
        },
      );

      return () => {
        isScreenFocused = false;
        appStateSubscription.remove();
        disconnectSocket();
        // Ignore responses that arrive after the screen lost focus.
        latestRequestIdRef.current += 1;
      };
    }, [eventId, refresh, handleSessionExpired]),
  );

  return {
    readyCheckState,
    loading,
    notFound,
    errorMessage,
    isLive,
    savingReadiness,
    refresh,
    setReady,
  };
};
