import { requireOptionalNativeModule } from "expo-modules-core";
export type Edit = {
  filter: string;
  intensity?: number;
  font?: string;
  textSize?: number;
  textColor?: string;
  textPosition?: string;
  frame?: string;
  borderColor?: string;
  maxDimension?: number;
  crop: "original" | "square" | "portrait";
  text: string;
  background: boolean;
  sticker: string;
  startMs: number;
  endMs: number;
};
const native = requireOptionalNativeModule<{
  exportMedia(uri: string, video: boolean, edit: Edit): Promise<string>;
}>("AfterglowMedia");
export async function exportMedia(uri: string, video: boolean, edit: Edit) {
  if (!native)
    throw new Error(
      "Editing needs the Android development build. Expo Go and iOS export are not supported yet.",
    );
  return native.exportMedia(uri, video, edit);
}