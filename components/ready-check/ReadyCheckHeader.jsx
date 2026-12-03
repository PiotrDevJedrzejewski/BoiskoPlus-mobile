import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { formatEventDateLabel } from "../../assets/utils/eventDisplay";
import { useThemedStyles } from "../../context/themeStore";
import { SPACING, BORDER_RADIUS } from "../../Theme/StyleConstants";
import { scale, scaleFont } from "../../Theme/ScalableStyles";

const TIME_TO_START_REFRESH_MS = 30 * 1000;

const STATE_LABELS = {
  scheduled: "Zaplanowany",
  open: "Otwarty",
  closed: "Zamknięty",
  skipped: "Pominięty",
};

const formatTimeToStart = (remainingMs) => {
  if (remainingMs <= 0) {
    return "Wydarzenie się rozpoczęło";
  }

  const totalMinutes = Math.ceil(remainingMs / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (hours === 0) {
    return `Start za ${minutes} min`;
  }
  if (minutes === 0) {
    return `Start za ${hours} h`;
  }
  return `Start za ${hours} h ${minutes} min`;
};

const ReadyCheckHeader = ({ readyCheckState, isLive }) => {
  const { styles } = useThemedStyles(createStyles);
  const { event, readyCheck, summary, serverNow } = readyCheckState;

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
  const timeToStartLabel = Number.isNaN(startMs)
    ? ""
    : formatTimeToStart(startMs - nowOnServerMs);

  return (
    <View style={styles.container}>
      <Text style={styles.eventName} numberOfLines={2}>
        {event.eventName}
      </Text>
      <Text style={styles.dateLabel}>{formatEventDateLabel(event)}</Text>
      {timeToStartLabel !== "" && (
        <Text style={styles.timeToStart}>{timeToStartLabel}</Text>
      )}

      <View style={styles.row}>
        <Text style={styles.stateLabel}>
          Stan: {STATE_LABELS[readyCheck.state] || readyCheck.state}
        </Text>
        <View style={styles.liveIndicator}>
          <View style={[styles.liveDot, isLive && styles.liveDot_active]} />
          <Text style={styles.liveText}>
            {isLive ? "Na żywo" : "Brak połączenia live"}
          </Text>
        </View>
      </View>

      <View style={styles.row}>
        <Text style={styles.counter}>
          Gotowi: {summary.ready}/{summary.maxPlayers}
        </Text>
        <Text style={styles.counter}>
          W składzie: {summary.active}/{summary.maxPlayers}
        </Text>
      </View>
    </View>
  );
};

export default ReadyCheckHeader;

const createStyles = (colors) =>
  StyleSheet.create({
    container: {
      backgroundColor: colors.secondaryCard,
      borderRadius: BORDER_RADIUS.lg,
      borderWidth: 1,
      borderColor: colors.border,
      padding: SPACING.md,
      marginBottom: SPACING.md,
      gap: SPACING.xs,
    },
    eventName: {
      fontSize: scaleFont(20, 0.35),
      fontFamily: "BarlowCondensed-Bold",
      color: colors.primaryText,
    },
    dateLabel: {
      fontSize: scaleFont(14, 0.35),
      fontFamily: "Inter-Regular",
      color: colors.secondaryText,
    },
    timeToStart: {
      fontSize: scaleFont(14, 0.35),
      fontFamily: "Inter-SemiBold",
      color: colors.PrimaryYellow,
    },
    row: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      marginTop: SPACING.sm,
    },
    stateLabel: {
      fontSize: scaleFont(14, 0.35),
      fontFamily: "Inter-SemiBold",
      color: colors.primaryText,
    },
    counter: {
      fontSize: scaleFont(14, 0.35),
      fontFamily: "Inter-Regular",
      color: colors.primaryText,
    },
    liveIndicator: {
      flexDirection: "row",
      alignItems: "center",
      gap: SPACING.xs,
    },
    liveDot: {
      width: scale(8),
      height: scale(8),
      borderRadius: scale(4),
      backgroundColor: colors.InactiveIcon,
    },
    liveDot_active: {
      backgroundColor: colors.OnlineDot,
    },
    liveText: {
      fontSize: scaleFont(12, 0.3),
      fontFamily: "Inter-Regular",
      color: colors.secondaryText,
    },
  });
