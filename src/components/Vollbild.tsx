// Vollbild.tsx — ein Fenster über den ganzen Schirm, das von unten hereinfährt
// (iPhone). Im Browser: Vollbild.web.tsx.
import React from 'react';
import { Modal } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

export function Vollbild({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <GestureHandlerRootView style={{ flex: 1 }}>{children}</GestureHandlerRootView>
    </Modal>
  );
}
