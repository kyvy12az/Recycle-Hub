import { requireNativeView, requireOptionalNativeModule } from "expo";
import type { ComponentType } from "react";
import { Platform, type ViewProps } from "react-native";

type ScannerState = {
  phase: "opening" | "ready" | "error";
  message: string;
};

export type Waste10NativeCameraProps = ViewProps & {
  active: boolean;
  debugFrames?: boolean;
  onScannerState?: (event: { nativeEvent: ScannerState }) => void;
  onObjectSelected?: (event: { nativeEvent: { label: string } }) => void;
  onScannerFrame?: (event: { nativeEvent: { json: string } }) => void;
};

export function resolveWaste10NativeCamera(): ComponentType<Waste10NativeCameraProps> | null {
  if (Platform.OS !== "android") return null;

  try {
    // Expo Go and the old Android APK do not contain this module.
    if (!requireOptionalNativeModule("Waste10Camera")) return null;
    return requireNativeView<Waste10NativeCameraProps>("Waste10Camera");
  } catch {
    return null;
  }
}

export const Waste10NativeCamera = resolveWaste10NativeCamera();