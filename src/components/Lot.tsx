// Lot.tsx — das Senkblei. Es heißt „hier stehst du" und steht deshalb nur in der
// Navigation, höchstens einmal je Ansicht. Als Schmuck gibt es das nicht.
import React from 'react';
import Svg, { Path } from 'react-native-svg';

export function Lot({ color, faden = 0 }: { color: string; /** Länge des Fadens darüber. */ faden?: number }) {
  return (
    <Svg width={9} height={14 + faden} viewBox={`0 ${-faden} 9 ${14 + faden}`}>
      {faden > 0 && <Path d={`M4.5 ${-faden}V1`} stroke={color} strokeWidth="1" />}
      <Path
        d="M3.925 0H5.075A1.05 1.05 0 0 1 5.075 2.1H3.925A1.05 1.05 0 0 1 3.925 0Z M0.3 4.77C0.3 3.79 0.98 3 1.82 3H7.18C8.02 3 8.7 3.79 8.7 4.77C8.7 6.5 7.69 9.24 5.54 13.32C5.1 14.14 3.9 14.14 3.46 13.32C1.31 9.24 0.3 6.5 0.3 4.77Z"
        fill={color}
      />
    </Svg>
  );
}
