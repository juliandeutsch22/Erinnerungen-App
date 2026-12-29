// Reiterblatt.web.tsx — im Browser legt die Navigation besuchte Bereiche nur hinter
// den aktuellen. Dort würden sie weiter gemessen und gemalt, jede Aufgabenzeile
// aller fünf Bereiche bei jedem Bild. Hier ruhen sie (public/index.html), behalten
// aber ihren Rollstand.
import { useIsFocused } from 'expo-router';
import React from 'react';
import { View } from 'react-native';

export function Reiterblatt({ children }: { children: React.ReactNode }) {
  const vorn = useIsFocused();
  return (
    <View style={{ flex: 1 }} {...({ dataSet: vorn ? {} : { ruht: '' } } as object)}>
      {children}
    </View>
  );
}
