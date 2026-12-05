import { StyleSheet, Text, View, Pressable } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { useThemedStyles } from "../../context/themeStore";
import { SPACING, BORDER_RADIUS } from "../../Theme/StyleConstants";
import { scaleFont } from "../../Theme/ScalableStyles";

// "Gotowi" and "Oczekujący" come straight from the server summary; the client never
// recomputes them. "Łącznie" is the match squad (Plan §4.8), passed in as `squad`.
const ReadyCheckTabs = ({ activeTab, onChange, summary, squad }) => {
  const { styles, colors } = useThemedStyles(createStyles);

  const tabs = [
    {
      key: "ready",
      label: "Gotowi",
      icon: "checkmark-circle-outline",
      value: String(summary.ready),
    },
    {
      key: "pending",
      label: "Oczekujący",
      icon: "time-outline",
      value: String(summary.pending),
    },
    {
      key: "all",
      label: "Łącznie",
      icon: "people-outline",
      value: `${squad.current} / ${squad.max}`,
    },
  ];

  return (
    <View style={styles.container}>
      {tabs.map((tab) => {
        const isActive = tab.key === activeTab;
        const accentColor = isActive ? colors.PrimaryGreen : colors.secondaryText;
        return (
          <Pressable
            key={tab.key}
            style={[styles.tab, isActive && styles.tab_active]}
            onPress={() => onChange(tab.key)}
          >
            <View style={styles.tab_header}>
              <Ionicons
                name={tab.icon}
                size={scaleFont(16, 0.35)}
                color={accentColor}
              />
              <Text
                style={[styles.tab_label, isActive && styles.tab_text_active]}
                numberOfLines={1}
              >
                {tab.label}
              </Text>
            </View>
            <Text
              style={[styles.tab_value, isActive && styles.tab_text_active]}
              numberOfLines={1}
            >
              {tab.value}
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
      gap: SPACING.xs,
      paddingVertical: SPACING.md,
      paddingHorizontal: SPACING.xs,
      borderRadius: BORDER_RADIUS.lg,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.backgroundSecondary,
    },
    tab_active: {
      borderColor: colors.PrimaryGreen,
      backgroundColor: colors.GlowGreen,
    },
    tab_header: {
      flexDirection: "row",
      alignItems: "center",
      gap: SPACING.xs,
    },
    tab_label: {
      fontSize: scaleFont(13, 0.35),
      fontFamily: "Inter-Regular",
      color: colors.secondaryText,
      flexShrink: 1,
    },
    tab_value: {
      fontSize: scaleFont(22, 0.35),
      fontFamily: "Inter-SemiBold",
      color: colors.primaryText,
    },
    tab_text_active: {
      color: colors.PrimaryGreen,
    },
  });
