import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { useRestTimer } from "../restTimer";
import { radius, useTheme } from "../theme";

function fmt(total: number): string {
  const t = Math.max(0, total);
  const m = Math.floor(t / 60);
  const s = t % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

const PRESETS = [60, 90, 120, 180];

/** Cronômetro de descanso REGRESSIVO (global). Ao zerar, dispara notificação sobreposta. */
export function RestTimer() {
  const { c } = useTheme();
  const { remaining, duration, running, toggle, reset, setDuration, addSeconds } = useRestTimer();
  const low = running && remaining <= 10;

  return (
    <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
      <View style={styles.top}>
        <View style={styles.left}>
          <Ionicons name="timer-outline" size={18} color={c.textMuted} />
          <Text style={[styles.label, { color: c.textMuted }]}>Descanso</Text>
        </View>
        <Text style={[styles.time, { color: low ? c.danger : running ? c.primary : c.text }]}>{fmt(remaining)}</Text>
        <View style={styles.btns}>
          <Pressable
            onPress={toggle}
            hitSlop={8}
            style={({ pressed }) => [styles.btn, { backgroundColor: c.primary, opacity: pressed ? 0.8 : 1 }]}
          >
            <Ionicons name={running ? "pause" : "play"} size={20} color={c.primaryText} />
          </Pressable>
          <Pressable
            onPress={reset}
            hitSlop={8}
            style={({ pressed }) => [styles.btn, { backgroundColor: c.chip, opacity: pressed ? 0.8 : 1 }]}
          >
            <Ionicons name="refresh" size={18} color={c.textMuted} />
          </Pressable>
        </View>
      </View>

      <View style={styles.controls}>
        <Pressable
          onPress={() => addSeconds(-15)}
          style={({ pressed }) => [styles.adj, { borderColor: c.border, opacity: pressed ? 0.6 : 1 }]}
        >
          <Text style={[styles.adjText, { color: c.textMuted }]}>−15s</Text>
        </Pressable>
        {PRESETS.map((p) => {
          const active = duration === p;
          return (
            <Pressable
              key={p}
              onPress={() => setDuration(p)}
              style={({ pressed }) => [
                styles.preset,
                { borderColor: active ? c.primary : c.border, backgroundColor: active ? c.primarySoft : "transparent", opacity: pressed ? 0.7 : 1 },
              ]}
            >
              <Text style={[styles.presetText, { color: active ? c.primary : c.textMuted }]}>{fmt(p)}</Text>
            </Pressable>
          );
        })}
        <Pressable
          onPress={() => addSeconds(15)}
          style={({ pressed }) => [styles.adj, { borderColor: c.border, opacity: pressed ? 0.6 : 1 }]}
        >
          <Text style={[styles.adjText, { color: c.textMuted }]}>+15s</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  top: { flexDirection: "row", alignItems: "center", gap: 12 },
  left: { flexDirection: "row", alignItems: "center", gap: 6 },
  label: { fontSize: 13, fontWeight: "600" },
  time: { flex: 1, fontSize: 30, fontWeight: "800", textAlign: "center", fontVariant: ["tabular-nums"] },
  btns: { flexDirection: "row", gap: 8 },
  btn: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center" },
  controls: { flexDirection: "row", alignItems: "center", gap: 6, justifyContent: "space-between" },
  preset: {
    flex: 1,
    alignItems: "center",
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingVertical: 7,
  },
  presetText: { fontSize: 13, fontWeight: "700", fontVariant: ["tabular-nums"] },
  adj: {
    alignItems: "center",
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingVertical: 7,
    paddingHorizontal: 8,
  },
  adjText: { fontSize: 12, fontWeight: "700" },
});
