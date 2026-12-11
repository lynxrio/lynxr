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
    recording: boolean;
    onState: (e: { nativeEvent: { state: string; message?: string } }) => void;
  }
> =
  Platform.OS === 'ios' && studioNative
    ? requireNativeViewManager('LynxrStudio')
    : (View as never);
