import { View, Text, StyleSheet, Modal, Pressable } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useThemedStyles } from "../../context/themeStore";
import { SPACING, BORDER_RADIUS, FONT_SIZE } from "../../Theme/StyleConstants";
import { moderateScale, scaleFont } from "../../Theme/ScalableStyles";
import { openStorePage } from "../../assets/utils/appVersion";

/**
 * UpdateRequiredModal — fullscreen blocking screen shown by NetworkGuard
 * when the installed app version is lower than the server's minAppVersion.
 */
const UpdateRequiredModal = ({ visible, currentVersion, requiredVersion }) => {
  const { styles, colors } = useThemedStyles(createStyles);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
    >
      <View style={styles.overlay}>
        <View style={styles.card}>
          <Ionicons
            name="cloud-download-outline"
            size={moderateScale(64, 0.35)}
            color={colors.PrimaryGreen}
          />

          <Text style={styles.title}>Wymagana aktualizacja</Text>
          <Text style={styles.subtitle}>
            Ta wersja aplikacji nie jest już wspierana.{"\n"}
            Zaktualizuj aplikację, aby dalej z niej korzystać.
          </Text>

          <Text style={styles.versionText}>
            Twoja wersja: {currentVersion}
            {"\n"}
            Wymagana wersja: {requiredVersion}
          </Text>

          <Pressable
            style={({ pressed }) => [
              styles.updateButton,
              pressed && styles.updateButtonPressed,
            ]}
            onPress={openStorePage}
          >
            <Text style={styles.updateButtonText}>Aktualizuj</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
};

const createStyles = (colors) =>
  StyleSheet.create({
    overlay: {
      flex: 1,
      backgroundColor: colors.background,
      justifyContent: "center",
      alignItems: "center",
    },
    card: {
      alignItems: "center",
      paddingHorizontal: SPACING.xl,
      paddingVertical: SPACING.xl,
    },
    title: {
      fontFamily: "BarlowCondensed-ExtraBold",
      fontSize: scaleFont(FONT_SIZE.xl),
      color: colors.primaryText,
      marginTop: SPACING.md,
      textAlign: "center",
    },
    subtitle: {
      fontFamily: "Inter-Regular",
      fontSize: scaleFont(FONT_SIZE.sm),
      color: colors.secondaryText,
      marginTop: SPACING.sm,
      textAlign: "center",
      lineHeight: scaleFont(20),
    },
    versionText: {
      fontFamily: "Inter-Regular",
      fontSize: scaleFont(FONT_SIZE.xs),
      color: colors.thirdText,
      marginTop: SPACING.lg,
      textAlign: "center",
      lineHeight: scaleFont(18),
    },
    updateButton: {
      marginTop: SPACING.xl,
      backgroundColor: colors.PrimaryYellow,
      borderRadius: BORDER_RADIUS.sm,
      paddingHorizontal: SPACING.xl,
      paddingVertical: SPACING.md,
    },
    updateButtonPressed: {
      backgroundColor: colors.GoldYellow,
    },
    updateButtonText: {
      fontFamily: "Inter-SemiBold",
      fontSize: scaleFont(FONT_SIZE.sm),
      color: colors.background,
    },
  });

export default UpdateRequiredModal;
