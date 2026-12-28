// Vollbild.web.tsx — wie Vollbild.tsx, mit derselben Bewegung wie die anderen
// Fenster (BottomSheet.web.tsx): sie fährt auch wieder hinaus.
import React, { useLayoutEffect, useRef } from 'react';
import { Modal } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { fahreHerein, fahreHinaus, stelleAbbild } from '@/lib/fensterfahrt';

export function Vollbild({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose}>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <Flaeche>{children}</Flaeche>
      </GestureHandlerRootView>
    </Modal>
  );
}

function Flaeche({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    fahreHerein(el);
    return () => {
      const abbild = stelleAbbild(el);
      if (abbild) fahreHinaus(abbild, abbild);
    };
  }, []);
  return (
    <div ref={ref} style={{ position: 'fixed', inset: 0, display: 'flex', flexDirection: 'column', willChange: 'transform' }}>
      {children}
    </div>
  );
}
