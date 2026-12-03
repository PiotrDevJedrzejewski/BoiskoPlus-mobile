import { StyleSheet, Text, View, Image } from "react-native";

import { useThemedStyles } from "../../context/themeStore";
import { SPACING, BORDER_RADIUS } from "../../Theme/StyleConstants";
import { scale, scaleFont } from "../../Theme/ScalableStyles";

const defaultAvatar = require("../../assets/images/defaultAvatar.png");

const STATUS_LABELS = {
  left: "Opuścił",
  rejected: "Odrzucony",
};

const ReadyCheckParticipantRow = ({ participant, isCurrentUser }) => {
  const { styles } = useThemedStyles(createStyles);

  const avatar = participant.user?.avatarUrl
    ? { uri: participant.user.avatarUrl }
    : defaultAvatar;
  const statusLabel = STATUS_LABELS[participant.status];

  return (
    <View style={[styles.row, isCurrentUser && styles.row_currentUser]}>
      <Image source={avatar} style={styles.avatar} />

      <View style={styles.info}>
        <Text style={styles.nickName} numberOfLines={1}>
          {participant.user?.nickName || "Użytkownik"}
        </Text>
        {statusLabel && <Text style={styles.statusLabel}>{statusLabel}</Text>}
      </View>

      {isCurrentUser && (
        <View style={styles.currentUserBadge}>
          <Text style={styles.currentUserBadge_text}>Ty</Text>
        </View>
      )}
    </View>
  );
};

export default ReadyCheckParticipantRow;

const createStyles = (colors) =>
  StyleSheet.create({
    row: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: colors.backgroundSecondary,
      borderRadius: BORDER_RADIUS.md,
      borderWidth: 1,
      borderColor: colors.border,
      padding: SPACING.sm,
      marginBottom: SPACING.sm,
    },
    row_currentUser: {
      borderColor: colors.PrimaryGreen,
    },
    avatar: {
      width: scale(44),
      height: scale(44),
      borderRadius: BORDER_RADIUS.sm,
      marginRight: SPACING.md,
    },
    info: {
      flex: 1,
      gap: SPACING.xs,
    },
    nickName: {
      fontSize: scaleFont(15, 0.35),
      fontFamily: "Inter-SemiBold",
      color: colors.primaryText,
    },
    statusLabel: {
      fontSize: scaleFont(12, 0.3),
      fontFamily: "Inter-Regular",
      color: colors.Danger,
    },
    currentUserBadge: {
      backgroundColor: colors.PrimaryGreen,
      borderRadius: BORDER_RADIUS.xs,
      paddingVertical: SPACING.xs,
      paddingHorizontal: SPACING.sm,
    },
    currentUserBadge_text: {
      fontSize: scaleFont(12, 0.3),
      fontFamily: "Inter-SemiBold",
      color: "#000",
    },
  });
