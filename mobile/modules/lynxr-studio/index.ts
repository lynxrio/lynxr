import {
  requireOptionalNativeModule,
  requireNativeViewManager,
} from 'expo-modules-core';
import type { ComponentType } from 'react';
import { Platform, View, type ViewProps } from 'react-native';
export const studioNative = requireOptionalNativeModule('LynxrStudio');
export const StudioCamera: ComponentType<
  ViewProps & {
    ownerId: string;
    projectId: string;
    shotId: string;
    facing: string;
    /** 1 is the lens as it is; the phone stops it where its camera does. */
    zoom?: number;
    recording: boolean;
    voiceFollow: boolean;
    /** Longest recording in seconds; 180 unless this is a continuous roll (600). */
    maxSeconds?: number;
    onState: (e: { nativeEvent: { state: string; message?: string } }) => void;
    onVoice: (e: {
      nativeEvent: { transcript: string; final: boolean; error: string };
    }) => void;
  }
> =
  Platform.OS === 'ios' && studioNative
    ? requireNativeViewManager('LynxrStudio')
    : (View as never);
