import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Animated, Easing, Modal, PanResponder, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { ArrowLeft, FileText, Recycle, TriangleAlert, X } from "lucide-react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import Colors from "@/constants/colors";
import { guideFor, labelFor } from "@/constants/wasteHandling";
import type { Detection } from "@/utils/liveDetections";

export function ScanHeader({ onBack }: { onBack: () => void }) {
  return (
    <SafeAreaView edges={["top"]} pointerEvents="box-none" style={s.header}>
      <Pressable style={s.back} onPress={onBack} accessibilityLabel="Rời màn quét rác" accessibilityRole="button">
        <ArrowLeft size={21} color={Colors.white} />
      </Pressable>
      <View style={s.headerPill}><Text style={s.headerTitle}>Quét rác</Text></View>
    </SafeAreaView>
  );
}

export function ScanHint() {
  return (
    <SafeAreaView pointerEvents="none" edges={["bottom"]} style={s.hint}>
      <Text style={s.hintText}>Chạm vào khung để xem hướng dẫn</Text>
    </SafeAreaView>
  );
}

export function WasteBox({ box, label, confidence, onSelect }: Detection & { onSelect: () => void }) {
  const caption = `${labelFor(label)} ${Math.round(confidence * 100)}%`;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Xem hướng dẫn: ${caption}`}
      onPress={onSelect} hitSlop={6} style={[
        s.box, {
          left: `${box.x1 * 100}%`, top: `${box.y1 * 100}%`,
          width: `${(box.x2 - box.x1) * 100}%`, height: `${(box.y2 - box.y1) * 100}%`,
        },
      ]}>
      <Text numberOfLines={1} style={s.boxLabel}>{caption}</Text>
    </Pressable>
  );
}

export type WasteSelection = { label: string };
export function WasteScanScreen({ onBack, children }: {
  onBack: () => void;
  children: (onSelect: (item: WasteSelection) => void, guideOpen: boolean) => ReactNode;
}) {
  const [selection, setSelection] = useState<WasteSelection | null>(null);
  const close = useCallback(() => setSelection(null), []);
  return (
    <View style={s.screen}>
      {children(setSelection, !!selection)}
      <ScanHeader onBack={onBack} />
      {selection && <WasteGuideSheet selection={selection} onClose={close} />}
    </View>
  );
}

export function WasteGuideSheet({ selection, onClose }: { selection: WasteSelection; onClose: () => void }) {
  const { height } = useWindowDimensions();
  const { bottom } = useSafeAreaInsets();
  const panelHeight = Math.round(height * 0.67);
  const offset = useRef(new Animated.Value(panelHeight)).current;
  const closing = useRef(false);
  const close = useMemo(() => () => {
    if (closing.current) return;
    closing.current = true;
    Animated.timing(offset, { toValue: panelHeight, duration: 185, useNativeDriver: true })
      .start(({ finished }) => { if (finished) onClose(); });
  }, [offset, panelHeight, onClose]);
  useEffect(() => {
    closing.current = false;
    const opening = Animated.timing(offset, { toValue: 0, duration: 245, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    opening.start();
    return () => offset.stopAnimation();
  }, [offset]);
  const drag = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => !closing.current && g.dy > 8 && g.dy > Math.abs(g.dx),
    onPanResponderMove: (_, g) => offset.setValue(Math.max(0, g.dy)),
    onPanResponderRelease: (_, g) => {
      if (g.dy > 75 || g.vy > 0.9) close();
      else Animated.spring(offset, { toValue: 0, bounciness: 0, useNativeDriver: true }).start();
    },
    onPanResponderTerminate: () => Animated.spring(offset, { toValue: 0, bounciness: 0, useNativeDriver: true }).start(),
  }), [close, offset]);

  const guide = guideFor(selection.label);
  const title = labelFor(selection.label);

  return (
    <Modal transparent visible animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={close}>
      <View style={s.modal}>
        <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={close} />
        <Animated.View accessibilityViewIsModal style={[s.panel, { height: panelHeight, transform: [{ translateY: offset }] }]}>
          <View {...drag.panHandlers} style={s.grab}>
            <View style={s.handle} />
          </View>
          <View style={s.titleRow}>
            <View style={s.material}>{selection.label === "paper" ? <FileText size={25} color={Colors.primary} /> : <Recycle size={25} color={Colors.primary} />}</View>
            <View style={s.titleCopy}>
              <Text style={s.eyebrow}>VẬT THỂ ĐÃ CHỌN</Text>
              <Text accessibilityRole="header" style={s.name}>{title}</Text>
              <Text style={s.summary}>{guide.summary}</Text>
            </View>
            <Pressable style={s.close} accessibilityRole="button" accessibilityLabel="Đóng hướng dẫn" onPress={close}>
              <X color={Colors.primaryDark} size={20} />
            </Pressable>
          </View>
          <ScrollView style={s.scroll} contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
            {guide.warning && (
              <View style={s.warning} accessibilityRole="alert">
                <TriangleAlert size={19} color="#9F2929" style={s.warningIcon} />
                <View style={s.warningCopy}>
                  <Text style={s.warningTitle}>Lưu ý: {guide.warning.title}</Text>
                  <Text style={s.warningDetail}>{guide.warning.detail}</Text>
                </View>
              </View>
            )}
            <Text accessibilityRole="header" style={s.heading}>Chuẩn bị trước khi phân loại</Text>
            <View style={s.card}>
              {guide.steps.map(([step, detail], i) => (
                <View key={step} style={[s.step, i !== 0 && s.stepBorder]}>
                  <View style={s.number}><Text style={s.numberText}>{i + 1}</Text></View>
                  <View style={s.stepCopy}><Text style={s.stepTitle}>{step}</Text><Text style={s.stepDetail}>{detail}</Text></View>
                </View>
              ))}
            </View>
            <View style={s.destination}><Recycle color={Colors.primaryDark} size={18} /><Text style={s.destinationText}>{guide.destination}</Text></View>
          </ScrollView>
          <View style={[s.footer, { paddingBottom: Math.max(bottom, 15) }]}>
            <Pressable style={s.done} accessibilityRole="button" onPress={close}><Text style={s.doneText}>Quay lại quét</Text></Pressable>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#000" },
  header: { position: "absolute", top: 0, left: 16, right: 16, paddingTop: 12, flexDirection: "row", alignItems: "center", justifyContent: "center" },
  back: { position: "absolute", bottom: 0, left: 0, height: 44, width: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: "#102418E8" },
  headerPill: { backgroundColor: "#102418E8", borderRadius: 22, paddingHorizontal: 27, minHeight: 44, justifyContent: "center" },
  headerTitle: { color: Colors.white, fontSize: 16, fontWeight: "700" },
  hint: { position: "absolute", bottom: 8, left: 14, right: 14, alignItems: "center" },
  hintText: { backgroundColor: "#102418E8", color: Colors.white, paddingVertical: 11, paddingHorizontal: 15, borderRadius: 20, fontWeight: "600", fontSize: 12, overflow: "hidden", textAlign: "center" },
  box: { position: "absolute", borderWidth: 2, borderColor: "#4ade80" },
  boxLabel: { position: "absolute", top: 0, left: 0, color: "#07130d", backgroundColor: "#4ade80", paddingHorizontal: 6, paddingVertical: 2, fontSize: 13, fontWeight: "800" },
  modal: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(6,18,11,0.19)" },
  panel: { backgroundColor: Colors.background, borderTopLeftRadius: 25, borderTopRightRadius: 25, overflow: "hidden" },
  grab: { height: 35, alignItems: "center", justifyContent: "center" },
  handle: { width: 36, height: 4, borderRadius: 3, backgroundColor: "#9FB4A3" },
  titleRow: { flexDirection: "row", alignItems: "flex-start", gap: 11, paddingHorizontal: 20, paddingBottom: 13 },
  material: { width: 48, height: 48, borderRadius: 14, backgroundColor: "#E4F1E5", justifyContent: "center", alignItems: "center" },
  titleCopy: { flex: 1 },
  eyebrow: { fontSize: 10, fontWeight: "700", letterSpacing: 0.5, color: Colors.primaryDark },
  name: { fontSize: 27, fontWeight: "800", color: Colors.text, lineHeight: 32 },
  summary: { fontSize: 12, lineHeight: 17, color: Colors.textSecondary },
  close: { backgroundColor: Colors.border, borderRadius: 22, width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  scroll: { flex: 1 },
  content: { paddingHorizontal: 20, paddingBottom: 5, gap: 10 },
  warning: { flexDirection: "row", alignItems: "flex-start", gap: 9, backgroundColor: "#FFF0EF", borderColor: "#F3C6C2", borderWidth: 1, borderRadius: 13, paddingHorizontal: 11, paddingVertical: 9 },
  warningIcon: { marginTop: 1 },
  warningCopy: { flex: 1, gap: 2 },
  warningTitle: { color: "#892525", fontSize: 13, fontWeight: "800" },
  warningDetail: { color: "#792A2A", fontSize: 12, lineHeight: 17 },
  heading: { color: Colors.text, fontSize: 17, fontWeight: "700" },
  card: { backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.border, borderRadius: 15, paddingHorizontal: 13 },
  step: { flexDirection: "row", gap: 9, paddingVertical: 10, alignItems: "flex-start" },
  stepBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Colors.border },
  number: { backgroundColor: "#E4F1E5", height: 26, width: 26, borderRadius: 13, alignItems: "center", justifyContent: "center" },
  numberText: { color: Colors.primaryDark, fontSize: 12, fontWeight: "700" },
  stepCopy: { flex: 1, gap: 2 },
  stepTitle: { fontSize: 13, color: Colors.text, fontWeight: "700" },
  stepDetail: { fontSize: 11, lineHeight: 16, color: Colors.textSecondary },
  destination: { borderRadius: 12, paddingVertical: 10, paddingHorizontal: 12, backgroundColor: "#E4F1E5", flexDirection: "row", alignItems: "center", gap: 8 },
  destinationText: { flex: 1, color: Colors.primaryDark, fontSize: 12, fontWeight: "700" },
  footer: { paddingHorizontal: 20, paddingTop: 10 },
  done: { minHeight: 45, borderRadius: 13, backgroundColor: Colors.primary, alignItems: "center", justifyContent: "center" },
  doneText: { color: Colors.white, fontSize: 14, fontWeight: "700" },
});
