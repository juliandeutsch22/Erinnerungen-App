// StoredImage.tsx — ein Foto aus der eigenen Ablage. Nativ ist die URI ein
// Dateipfad und geht direkt an <Image>; in der Web-App liegt das Bild als Blob
// im Browser-Speicher und braucht erst eine Anzeige-Adresse.
import React, { useEffect, useState } from 'react';
import { Image, type ImageProps } from 'react-native';

import { anzeigeUrl, istWebDatei } from '@/data/web/dateien';

/** Anzeigbare Adresse einer gespeicherten Foto-URI; null, solange sie lädt. */
export function useStoredUri(uri: string): string | null {
  const direkt = !istWebDatei(uri);
  const [geladen, setGeladen] = useState<{ uri: string; url: string | null } | null>(null);
  useEffect(() => {
    if (direkt) return;
    let da = true;
    void anzeigeUrl(uri)
      .catch(() => null)
      .then((url) => {
        if (da) setGeladen({ uri, url });
      });
    return () => {
      da = false;
    };
  }, [uri, direkt]);
  if (direkt) return uri;
  return geladen?.uri === uri ? geladen.url : null;
}

export function StoredImage({ uri, ...rest }: Omit<ImageProps, 'source'> & { uri: string }) {
  const url = useStoredUri(uri);
  return <Image {...rest} source={url ? { uri: url } : undefined} />;
}
