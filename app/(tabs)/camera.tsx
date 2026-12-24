import { useEffect, useRef, useState } from "react";
import { useIsFocused, useRouter } from "expo-router";
import { CameraView, useCameraPermissions } from "expo-camera";
import { GLView, type ExpoWebGLRenderingContext } from "expo-gl";
import { ActivityIndicator, AppState, Linking, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLiveWasteDetection } from "@/hooks/useLiveWasteDetection";
import { Waste10NativeCamera } from "@/lib/waste10NativeCamera";
import { ScanHeader, ScanHint, WasteBox, WasteScanScreen, type WasteSelection } from "@/components/WasteScanGuide";

type ScannerProps = { onSelect: (item: WasteSelection) => void; guideOpen: boolean };

function LiveScanner({ onSelect, guideOpen }: ScannerProps) {
  const [camera, setCamera] = useState<CameraView | null>(null);
  const [ready, setReady] = useState(false);
  const [glView, setGlView] = useState<GLView | null>(null);
  const [gl, setGl] = useState<ExpoWebGLRenderingContext | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const { detections, status } = useLiveWasteDetection(ready ? camera : null, glView, gl);

  return (
    <View style={styles.container}>
      <CameraView
        ref={setCamera}
        style={StyleSheet.absoluteFill}
        facing="back"
        onCameraReady={() => {
          setCameraError(null);
          setReady(true);
        }}
        onMountError={({ message }) => setCameraError(message)}
      />
      <GLView
        ref={setGlView}
        onContextCreate={setGl}
        style={StyleSheet.absoluteFill}
        {...(Platform.OS === "ios" ? { msaaSamples: 0 } : {})}
      />
      <View pointerEvents="box-none" style={styles.overlay}>
        {detections.map(item => (
          <WasteBox key={item.id} {...item} onSelect={() => onSelect({ label: item.label })} />
        ))}
      </View>
      {!guideOpen && !cameraError && detections.length > 0 && <ScanHint />}
      {(!guideOpen && (cameraError || detections.length === 0)) && (
        <SafeAreaView pointerEvents="none" edges={["bottom"]} style={styles.status}>
          <Text style={styles.text}>{cameraError ?? status}</Text>
        </SafeAreaView>
      )}
    </View>
  );
}

function AndroidLocalScanner({ onUseServer, onSelect, guideOpen }: ScannerProps & { onUseServer: () => void }) {
  const [ready, setReady] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const debugFrames = process.env.EXPO_PUBLIC_AI_DEBUG === "1";
  const NativeCamera = Waste10NativeCamera;
  if (!NativeCamera) return <LiveScanner onSelect={onSelect} guideOpen={guideOpen} />;

  return (
    <View style={styles.container}>
      <NativeCamera
        key={attempt}
        style={StyleSheet.absoluteFill}
        active={!problem}
        debugFrames={debugFrames}
        onObjectSelected={({ nativeEvent }) => onSelect({ label: nativeEvent.label })}
        onScannerState={({ nativeEvent }) => {
          setReady(nativeEvent.phase === "ready");
          setProblem(nativeEvent.phase === "error" ? nativeEvent.message : null);
        }}
        onScannerFrame={debugFrames ? ({ nativeEvent }) => {
          console.log("[camera-ai] on-device", nativeEvent.json);
        } : undefined}
      />
      <SafeAreaView pointerEvents="none" edges={["top"]} style={styles.nativeBadge}>
        <Text style={styles.nativeBadgeText}>V2 Plus · Trên thiết bị</Text>
      </SafeAreaView>
      {ready && !problem && !guideOpen && <ScanHint />}
      {!ready && !problem && (
        <SafeAreaView pointerEvents="none" edges={["bottom"]} style={styles.status}>
          <Text style={styles.text}>Đang mở camera và nạp V2 Plus…</Text>
        </SafeAreaView>
      )}
      {problem && (
        <View style={styles.nativeError}>
          <Text accessibilityRole="alert" style={styles.text}>{problem}</Text>
          <Pressable accessibilityRole="button" style={styles.button} onPress={() => {
            setProblem(null);
            setReady(false);
            setAttempt(value => value + 1);
          }}>
            <Text style={styles.buttonText}>Mở lại camera</Text>
          </Pressable>
          <Pressable accessibilityRole="button" style={styles.serverButton} onPress={onUseServer}>
            <Text style={styles.text}>Dùng máy chủ AI như trước</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

export default function CameraScreen() {
  const [permission, requestPermission] = useCameraPermissions();
  const focused = useIsFocused();
  const router = useRouter();
  const goBack = () => router.navigate("/");
  const [foreground, setForeground] = useState(AppState.currentState === "active");
  const requestedPermission = useRef(false);
  const [useServer, setUseServer] = useState(false);

  useEffect(() => {
    if (focused && permission?.status === "undetermined" && !requestedPermission.current) {
      requestedPermission.current = true;
      void requestPermission().catch(() => undefined);
    }
  }, [focused, permission?.status, requestPermission]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", state => {
      setForeground(state === "active");
    });
    return () => subscription.remove();
  }, []);

  if (!permission) {
    return <View style={styles.center}><ActivityIndicator color="#4ade80" /></View>;
  }

  if (!permission.granted) {
    return (
      <View style={styles.center}>
        <ScanHeader onBack={goBack} />
        <Text style={styles.text}>Cho phép camera để quét rác trực tiếp.</Text>
        <Pressable
          accessibilityRole="button"
          style={styles.button}
          onPress={() => permission.canAskAgain ? requestPermission() : Linking.openSettings()}
        >
          <Text style={styles.buttonText}>
            {permission.canAskAgain ? "Cấp quyền camera" : "Mở cài đặt"}
          </Text>
        </Pressable>
      </View>
    );
  }

  if (!focused || !foreground) return <View style={styles.container} />;
  return (
    <WasteScanScreen onBack={goBack}>
      {(onSelect, guideOpen) => (
        <>
          {Waste10NativeCamera && !useServer
            ? <AndroidLocalScanner onUseServer={() => setUseServer(true)} onSelect={onSelect} guideOpen={guideOpen} />
            : <LiveScanner onSelect={onSelect} guideOpen={guideOpen} />}
          {Waste10NativeCamera && useServer && !guideOpen && (
            <SafeAreaView edges={["top"]} style={styles.serverBadge} pointerEvents="box-none">
              <Pressable style={styles.serverButton} onPress={() => setUseServer(false)} accessibilityRole="button">
                <Text style={styles.text}>Về V2 Plus trên thiết bị</Text>
              </Pressable>
            </SafeAreaView>
          )}
        </>
      )}
    </WasteScanScreen>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000" },
  center: {
    flex: 1,
    backgroundColor: "#07130d",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 16,
  },
  overlay: { ...StyleSheet.absoluteFill, overflow: "hidden" },
  status: {
    position: "absolute",
    alignSelf: "center",
    bottom: 24,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: "#07130dcc",
  },
  text: { color: "#fff", textAlign: "center" },
  button: { backgroundColor: "#4ade80", padding: 12, borderRadius: 8 },
  buttonText: { color: "#07130d", fontWeight: "700" },
  nativeBadge: { position: "absolute", right: 16, top: 66 },
  serverBadge: { position: "absolute", right: 16, top: 60 },
  nativeBadgeText: {
    color: "#ffffff", backgroundColor: "#07130ddd", fontSize: 12, fontWeight: "700",
    paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6, overflow: "hidden",
  },
  nativeError: {
    ...StyleSheet.absoluteFill, backgroundColor: "#07130d",
    alignItems: "center", justifyContent: "center", gap: 14, padding: 24,
  },
  serverButton: { paddingVertical: 9, paddingHorizontal: 12, borderRadius: 6, borderWidth: 1, borderColor: "#4ade80" },
});
