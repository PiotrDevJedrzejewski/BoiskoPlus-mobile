import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { formatEventDateLabel } from "../../assets/utils/eventDisplay";
import { useThemedStyles } from "../../context/themeStore";
import { SPACING, BORDER_RADIUS } from "../../Theme/StyleConstants";
import { scaleFont } from "../../Theme/ScalableStyles";

const TIME_TO_START_REFRESH_MS = 30 * 1000;

const formatTimeToStart = (remainingMs) => {
  const totalMinutes = Math.ceil(remainingMs / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (hours === 0) {
    return `${minutes} min`;
  }
  if (minutes === 0) {
    return `${hours} h`;
  }
  return `${hours} h ${minutes} min`;
};

const ReadyCheckHeader = ({ readyCheckState }) => {
  const { styles, colors } = useThemedStyles(createStyles);
  const { event, serverNow } = readyCheckState;

  // The phone clock can be off, so the countdown runs on the server's time.
  const serverOffsetMsRef = useRef(0);
  const [nowOnServerMs, setNowOnServerMs] = useState(() => Date.now());

  useEffect(() => {
    const serverNowMs = new Date(serverNow).getTime();
    serverOffsetMsRef.current = Number.isNaN(serverNowMs)
      ? 0
      : serverNowMs - Date.now();
    setNowOnServerMs(Date.now() + serverOffsetMsRef.current);
  }, [readyCheckState]);

  useEffect(() => {
    const intervalId = setInterval(() => {
      setNowOnServerMs(Date.now() + serverOffsetMsRef.current);
    }, TIME_TO_START_REFRESH_MS);
    return () => clearInterval(intervalId);
  }, []);

  const startMs = new Date(event.startDateTime).getTime();
  if (Number.isNaN(startMs)) {
    return null;
  }

  const remainingMs = startMs - nowOnServerMs;
  const hasStarted = remainingMs <= 0;

  return (
    <View style={styles.container}>
      {!hasStarted && (
        <Text style={styles.label}>Twoja gra rozpoczyna się za:</Text>
      )}

      <View style={styles.countdownBox}>
        <View style={styles.countdownBox_left}>
          <Ionicons
            name="time-outline"
            size={scaleFont(24, 0.35)}
            color={colors.PrimaryGreen}
          />
          <Text style={styles.countdownBox_time}>
            {hasStarted
              ? "Wydarzenie się rozpoczęło"
              : formatTimeToStart(remainingMs)}
          </Text>
        </View>
        <Text style={styles.countdownBox_date}>
          {formatEventDateLabel(event)}
        </Text>
      </View>
    </View>
  );
};

export default ReadyCheckHeader;

const createStyles = (colors) =>
  StyleSheet.create({
    container: {
      gap: SPACING.sm,
      marginBottom: SPACING.md,
      marginTop: SPACING.md,
    },
    label: {
      fontSize: scaleFont(14, 0.35),
      fontFamily: "Inter-Regular",
      color: colors.secondaryText,
    },
    countdownBox: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: SPACING.sm,
      backgroundColor: colors.GlowGreen,
      borderRadius: BORDER_RADIUS.lg,
      borderWidth: 1,
      borderColor: colors.PrimaryGreen,
      paddingVertical: SPACING.md,
      paddingHorizontal: SPACING.md,
    },
    countdownBox_left: {
      flexDirection: "row",
      alignItems: "center",
      gap: SPACING.sm,
      flexShrink: 1,
    },
    countdownBox_time: {
      fontSize: scaleFont(22, 0.35),
      fontFamily: "Inter-SemiBold",
      color: colors.PrimaryGreen,
      flexShrink: 1,
    },
    countdownBox_date: {
      fontSize: scaleFont(13, 0.35),
      fontFamily: "Inter-Regular",
      color: colors.secondaryText,
    },
  });
