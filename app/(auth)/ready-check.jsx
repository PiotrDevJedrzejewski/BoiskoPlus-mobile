import { useState } from "react";
import {
  StyleSheet,
  Text,
  View,
  FlatList,
  Pressable,
  ActivityIndicator,
  InteractionManager,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import AntDesign from "@expo/vector-icons/AntDesign";
import { useRouter, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Toast } from "toastify-react-native";

import ReadyCheckHeader from "../../components/ready-check/ReadyCheckHeader";
import ReadyCheckTabs from "../../components/ready-check/ReadyCheckTabs";
import ReadyCheckParticipantRow from "../../components/ready-check/ReadyCheckParticipantRow";
import EventSimpleCard from "../../components/Cards/EventSimpleCard";
import PlayerCardUnregister from "../../components/PlayerCardUnregister";
import ConfirmModal from "../../components/popup/ConfirmModal";
import customFetch from "../../assets/utils/customFetch";
import {
  getEventSquad,
  getUnregisteredPlayersCount,
} from "../../assets/utils/eventDisplay";
import { useReadyCheck } from "../../assets/hooks/useReadyCheck";
import { useAuth } from "../../context/AuthContext";
import { useSocketStore } from "../../context/socketStore";

import { useThemedStyles } from "../../context/themeStore";
import { SPACING, BORDER_RADIUS } from "../../Theme/StyleConstants";
import { scale, scaleFont } from "../../Theme/ScalableStyles";

const ORGANIZER_REASON = "Organizator zmienia udział w edycji wydarzenia";
const NOT_ACTIVE_REASON = "Nie jesteś aktywnym uczestnikiem";

const formatClockTime = (isoDate) => {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return date.toLocaleTimeString("pl-PL", {
    hour: "2-digit",
    minute: "2-digit",
  });
};

// Left and rejected entries are technical history, so the screen lists only active ones.
const getParticipantsForTab = (participants, activeTab) => {
  if (activeTab === "all") {
    return participants.filter(
      (participant) =>
        participant.status === "ready" || participant.status === "pending",
    );
  }
  return participants.filter((participant) => participant.status === activeTab);
};

// Maps the Ready Check role/status to the participation badge shown on EventSimpleCard.
const getMyEventStatus = (currentUser) => {
  if (currentUser.role === "organizer") {
    return "owner";
  }
  if (currentUser.status === "pending" || currentUser.status === "ready") {
    return "accepted";
  }
  if (currentUser.status === "rejected") {
    return "rejected";
  }
  return null;
};

// Explains why the readiness button is disabled, or returns null when it is usable.
const getReadinessDisabledReason = (readyCheckState) => {
  const { readyCheck, currentUser } = readyCheckState;
  const isActiveParticipant =
    currentUser.status === "pending" || currentUser.status === "ready";

  if (!isActiveParticipant) {
    return currentUser.role === "organizer"
      ? ORGANIZER_REASON
      : NOT_ACTIVE_REASON;
  }
  if (readyCheck.state === "scheduled") {
    return readyCheck.triggerAt
      ? `Potwierdzanie gotowości otworzy się o ${formatClockTime(readyCheck.triggerAt)}`
      : "Potwierdzanie gotowości jeszcze się nie otworzyło";
  }
  if (readyCheck.state === "skipped") {
    return "Potwierdzanie gotowości nie jest aktywne dla tego terminu";
  }
  if (readyCheck.state === "closed") {
    return "Wydarzenie się rozpoczęło";
  }
  return null;
};

const getLeaveDisabledReason = (readyCheckState) => {
  const { currentUser } = readyCheckState;
  const isActiveParticipant =
    currentUser.status === "pending" || currentUser.status === "ready";

  if (currentUser.role === "organizer") {
    return ORGANIZER_REASON;
  }
  if (!isActiveParticipant) {
    return NOT_ACTIVE_REASON;
  }
  return null;
};

const getReadinessAction = (readyCheckState) => {
  const isReady = readyCheckState.currentUser.status === "ready";
  return {
    label: isReady ? "Wycofaj gotowość" : "Potwierdź gotowość",
    icon: isReady ? "close" : "checkmark",
    nextReady: !isReady,
    disabledReason: getReadinessDisabledReason(readyCheckState),
  };
};

const ReadyCheckScreen = () => {
  const { styles, colors } = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { eventId } = useLocalSearchParams();
  const { user } = useAuth();

  const {
    readyCheckState,
    loading,
    notFound,
    errorMessage,
    savingReadiness,
    refresh,
    setReady,
  } = useReadyCheck(eventId);

  const [activeTab, setActiveTab] = useState("pending");
  const [showLeaveModal, setShowLeaveModal] = useState(false);
  const [leaveLoading, setLeaveLoading] = useState(false);

  const goBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(auth)/events-managment/events-dashboard");
    }
  };

  const openEvent = () => {
    router.push(`/(auth)/single-event?id=${eventId}`);
  };

  const handleSetReady = async (ready) => {
    const result = await setReady(ready);
    if (!result.success) {
      Toast.error(result.message, "top");
    }
  };

  const handleCloseLeaveModal = () => {
    if (leaveLoading) {
      return;
    }
    setShowLeaveModal(false);
  };

  const handleConfirmLeave = async () => {
    setLeaveLoading(true);
    try {
      await customFetch.delete(`/status/events/${eventId}/leave`);
      setShowLeaveModal(false);
      useSocketStore.getState().setLastStatusUpdate({
        timestamp: Date.now(),
        eventId,
        newStatus: "left",
      });
      refresh();
      // The toast waits for the modal to close: showing an overlay during the native
      // modal's closing animation can freeze touch on some Android devices.
      InteractionManager.runAfterInteractions(() => {
        Toast.success("Pomyślnie wycofano z wydarzenia");
      });
    } catch (error) {
      setShowLeaveModal(false);
      InteractionManager.runAfterInteractions(() => {
        Toast.error(
          error?.response?.data?.msg || "Nie udało się opuścić wydarzenia",
          "top",
        );
      });
    } finally {
      setLeaveLoading(false);
    }
  };

  const renderTopBar = () => (
    <View style={styles.topBar}>
      <Pressable
        style={styles.topBar_side}
        onPress={goBack}
        hitSlop={SPACING.md}
      >
        <AntDesign
          name="arrow-left"
          size={scaleFont(22)}
          color={colors.PrimaryGreen}
        />
      </Pressable>
      <View style={styles.topBar_titleRow}>
        <Ionicons
          name="notifications"
          size={scaleFont(20, 0.35)}
          color={colors.PrimaryYellow}
        />
        <Text style={styles.topBar_title} numberOfLines={1}>
          Przypomnienie o wydarzeniu
        </Text>
      </View>
      <View style={styles.topBar_side} />
    </View>
  );

  if (loading) {
    return (
      <View style={styles.centeredContainer}>
        <ActivityIndicator size="large" color={colors.PrimaryGreen} />
        <Text style={styles.messageText}>Ładowanie przypomnienia...</Text>
      </View>
    );
  }

  if (notFound) {
    return (
      <View style={styles.centeredContainer}>
        <Ionicons
          name="alert-circle"
          size={scaleFont(64, 0.35)}
          color={colors.Danger}
        />
        <Text style={styles.messageText}>Przypomnienie nie jest dostępne</Text>
        <Pressable style={styles.primaryButton} onPress={goBack}>
          <Text style={styles.primaryButton_text}>WRÓĆ</Text>
        </Pressable>
      </View>
    );
  }

  if (!readyCheckState) {
    return (
      <View style={styles.centeredContainer}>
        <Ionicons
          name="alert-circle"
          size={scaleFont(64, 0.35)}
          color={colors.Danger}
        />
        <Text style={styles.messageText}>
          {errorMessage || "Nie udało się pobrać przypomnienia"}
        </Text>
        <Pressable style={styles.primaryButton} onPress={refresh}>
          <Text style={styles.primaryButton_text}>Spróbuj ponownie</Text>
        </Pressable>
        <Pressable onPress={goBack} hitSlop={SPACING.md}>
          <Text style={styles.linkText}>Wróć</Text>
        </Pressable>
      </View>
    );
  }

  const action = getReadinessAction(readyCheckState);
  const isActionEnabled = action.disabledReason === null;
  const canLeave = getLeaveDisabledReason(readyCheckState) === null;
  const squad = getEventSquad(readyCheckState.event);
  const unregisteredPlayersCount = getUnregisteredPlayersCount(
    readyCheckState.event,
  );
  const participantsForTab = getParticipantsForTab(
    readyCheckState.participants,
    activeTab,
  );

  const listHeader = (
    <View style={styles.listHeader}>
      <ReadyCheckHeader readyCheckState={readyCheckState} />

      <EventSimpleCard
        event={readyCheckState.event}
        myStatus={getMyEventStatus(readyCheckState.currentUser)}
        onPress={openEvent}
      />

      {errorMessage && <Text style={styles.errorBanner}>{errorMessage}</Text>}

      <ReadyCheckTabs
        activeTab={activeTab}
        onChange={setActiveTab}
        summary={readyCheckState.summary}
        squad={squad}
      />

      <Pressable
        style={[
          styles.actionButton,
          (!isActionEnabled || savingReadiness) && styles.actionButton_disabled,
        ]}
        onPress={() => handleSetReady(action.nextReady)}
        disabled={!isActionEnabled || savingReadiness}
      >
        {savingReadiness ? (
          <ActivityIndicator size="small" color="#000" />
        ) : (
          <>
            <Ionicons name={action.icon} size={scaleFont(22)} color="#000" />
            <Text style={styles.actionButton_text}>{action.label}</Text>
          </>
        )}
      </Pressable>
      {action.disabledReason && (
        <Text style={styles.disabledReason}>{action.disabledReason}</Text>
      )}

      <Pressable style={styles.secondaryButton} onPress={openEvent}>
        <Text style={styles.secondaryButton_text}>Otwórz wydarzenie</Text>
      </Pressable>

      {unregisteredPlayersCount > 0 && (
        <PlayerCardUnregister count={unregisteredPlayersCount} />
      )}
    </View>
  );

  const listFooter = canLeave ? (
    <Pressable
      style={styles.leaveButton}
      onPress={() => setShowLeaveModal(true)}
      hitSlop={SPACING.sm}
    >
      <Text style={styles.leaveButton_text}>Opuść wydarzenie</Text>
    </Pressable>
  ) : null;

  return (
    <View style={styles.screen}>
      {renderTopBar()}

      <FlatList
        data={participantsForTab}
        keyExtractor={(participant) => String(participant.user._id)}
        renderItem={({ item: participant }) => (
          <ReadyCheckParticipantRow
            participant={participant}
            isCurrentUser={String(participant.user._id) === String(user?._id)}
          />
        )}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={
          unregisteredPlayersCount > 0 ? null : (
            <Text style={styles.emptyText}>
              Brak uczestników w tej zakładce
            </Text>
          )
        }
        ListFooterComponent={listFooter}
        contentContainerStyle={{ paddingBottom: insets.bottom + SPACING.lg }}
        showsVerticalScrollIndicator={false}
      />

      <ConfirmModal
        visible={showLeaveModal}
        onClose={handleCloseLeaveModal}
        onConfirm={handleConfirmLeave}
        title="Na pewno chcesz opuścić wydarzenie?"
        actionText="OPUŚĆ"
        confirmButtonText="Tak"
        cancelButtonText="Anuluj"
        confirmDelaySeconds={5}
        loading={leaveLoading}
      />
    </View>
  );
};

export default ReadyCheckScreen;

const createStyles = (colors) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: colors.background,
      paddingHorizontal: SPACING.md,
      paddingTop: SPACING.md,
    },
    centeredContainer: {
      flex: 1,
      backgroundColor: colors.background,
      justifyContent: "center",
      alignItems: "center",
      gap: SPACING.md,
      padding: SPACING.lg,
    },
    messageText: {
      fontSize: scaleFont(14, 0.35),
      fontFamily: "Inter-Regular",
      color: colors.primaryText,
      textAlign: "center",
    },
    primaryButton: {
      backgroundColor: colors.PrimaryGreen,
      borderRadius: BORDER_RADIUS.md,
      paddingVertical: SPACING.sm,
      paddingHorizontal: SPACING.xl,
    },
    primaryButton_text: {
      fontSize: scaleFont(14, 0.35),
      color: "#000",
      fontFamily: "Inter-SemiBold",
    },
    linkText: {
      fontSize: scaleFont(14, 0.35),
      fontFamily: "Inter-Regular",
      color: colors.secondaryText,
    },

    topBar: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: SPACING.md,
    },
    topBar_side: {
      width: scale(32),
      justifyContent: "center",
    },
    topBar_titleRow: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: SPACING.sm,
    },
    topBar_title: {
      fontSize: scaleFont(20, 0.35),
      color: colors.primaryText,
      fontFamily: "BarlowCondensed-Bold",
      textAlign: "center",
      flexShrink: 1,
    },

    listHeader: {
      marginBottom: SPACING.md,
    },
    errorBanner: {
      fontSize: scaleFont(13, 0.35),
      fontFamily: "Inter-Regular",
      color: colors.Danger,
      textAlign: "center",
      marginBottom: SPACING.md,
    },
    actionButton: {
      flexDirection: "row",
      gap: SPACING.sm,
      backgroundColor: colors.PrimaryGreen,
      borderRadius: BORDER_RADIUS.lg,
      paddingVertical: SPACING.md,
      alignItems: "center",
      justifyContent: "center",
    },
    actionButton_disabled: {
      opacity: 0.4,
    },
    actionButton_text: {
      fontSize: scaleFont(17, 0.35),
      fontFamily: "Inter-SemiBold",
      color: "#000",
    },
    secondaryButton: {
      marginTop: SPACING.md,
      backgroundColor: colors.backgroundSecondary,
      borderRadius: BORDER_RADIUS.lg,
      borderWidth: 1,
      borderColor: colors.border,
      paddingVertical: SPACING.md,
      alignItems: "center",
      justifyContent: "center",
    },
    secondaryButton_text: {
      fontSize: scaleFont(15, 0.35),
      fontFamily: "Inter-Regular",
      color: colors.primaryText,
    },
    leaveButton: {
      alignSelf: "center",
      marginTop: SPACING.lg,
      paddingVertical: SPACING.sm,
    },
    leaveButton_text: {
      fontSize: scaleFont(14, 0.35),
      fontFamily: "Inter-Regular",
      color: colors.Danger,
    },
    disabledReason: {
      fontSize: scaleFont(12, 0.3),
      fontFamily: "Inter-Regular",
      color: colors.secondaryText,
      textAlign: "center",
      marginTop: SPACING.sm,
    },
    emptyText: {
      fontSize: scaleFont(14, 0.35),
      fontFamily: "Inter-Regular",
      color: colors.secondaryText,
      textAlign: "center",
      marginTop: SPACING.lg,
    },
  });
