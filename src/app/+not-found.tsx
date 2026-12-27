// +not-found.tsx — unbekannte Adresse (nur in der Web-App erreichbar).
import React from 'react';

import { NichtGefunden } from '@/components/NichtGefunden';

export default function UnbekannteSeite() {
  return <NichtGefunden title="Diese Seite gibt es nicht" body="Vielleicht hat sich die Adresse geändert." />;
}
