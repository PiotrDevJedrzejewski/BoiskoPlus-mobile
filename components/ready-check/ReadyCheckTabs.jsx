import { StyleSheet, Text, View, Pressable } from "react-native";

import { useThemedStyles } from "../../context/themeStore";
import { SPACING, BORDER_RADIUS } from "../../Theme/StyleConstants";
import { scaleFont } from "../../Theme/ScalableStyles";

// Counters come straight from the server summary; the client never recomputes them.
const ReadyCheckTabs = ({ activeTab, onChange, summary }) => {
  const { styles } = useThemedStyles(createStyles);

  const tabs = [
    { key: "pending", label: "Oczekujący", count: summary.pending },
    { key: "ready", label: "Gotowi", count: summary.ready },
    { key: "left", label: "Odeszli", count: summary.left + summary.rejected },
  ];

  return (
    <View style={styles.container}>
      {tabs.map((tab) => {
        const isActive = tab.key === activeTab;
        return (
          <Pressable
            key={tab.key}
            style={[styles.tab, isActive && styles.tab_active]}
            onPress={() => onChange(tab.key)}
          >
            <Text style={[styles.tab_label, isActive && styles.tab_label_active]}>
              {tab.label}
            </Text>
            <Text style={[styles.tab_count, isActive && styles.tab_label_active]}>
              {tab.count}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
};

export default ReadyCheckTabs;

const createStyles = (colors) =>
  StyleSheet.create({
    container: {
      flexDirection: "row",
      gap: SPACING.sm,
      marginBottom: SPACING.md,
    },
    tab: {
      flex: 1,
      alignItems: "center",
      paddingVertical: SPACING.sm,
      borderRadius: BORDER_RADIUS.md,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.backgroundSecondary,
    },
    tab_active: {
      borderColor: colors.PrimaryGreen,
      backgroundColor: colors.GlowGreen,
    },
    tab_label: {
      fontSize: scaleFont(13, 0.35),
      fontFamily: "Inter-Regular",
      color: colors.secondaryText,
    },
    tab_label_active: {
      color: colors.PrimaryGreen,
    },
    tab_count: {
      fontSize: scaleFont(18, 0.35),
      fontFamily: "BarlowCondensed-Bold",
      color: colors.secondaryText,
    },
  });
