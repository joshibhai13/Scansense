import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Polygon } from 'react-native-svg';

import { DocumentCorners, DocumentStabilityStatus } from '@/types/scan';

interface DocumentOutlineProps {
  width: number;
  height: number;
  corners: DocumentCorners | null;
  status: DocumentStabilityStatus;
}

function getStrokeColor(status: DocumentStabilityStatus): string {
  switch (status) {
    case 'ready':
      return '#30D158';
    case 'stabilizing':
      return '#0A84FF';
    case 'too-close-or-clipped':
    case 'too-small':
    case 'blurry':
      return '#FF9F0A';
    default:
      return '#8E8E93';
  }
}

export function DocumentOutline({
  width,
  height,
  corners,
  status,
}: DocumentOutlineProps) {
  if (width <= 0 || height <= 0 || !corners) {
    return null;
  }

  const pts = [
    corners.topLeft,
    corners.topRight,
    corners.bottomRight,
    corners.bottomLeft,
  ].map((p) => ({
    x: p.x * width,
    y: p.y * height,
  }));

  const pointsAttr = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const strokeColor = getStrokeColor(status);
  const fillColor =
    status === 'ready'
      ? 'rgba(48, 209, 88, 0.16)'
      : status === 'stabilizing'
        ? 'rgba(10, 132, 255, 0.14)'
        : 'rgba(255, 159, 10, 0.12)';

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width={width} height={height}>
        <Polygon
          points={pointsAttr}
          fill={fillColor}
          stroke={strokeColor}
          strokeWidth={3}
          strokeLinejoin="round"
        />
        {pts.map((pt, idx) => (
          <Circle
            key={idx}
            cx={pt.x}
            cy={pt.y}
            r={6}
            fill={strokeColor}
            stroke="#FFFFFF"
            strokeWidth={2}
          />
        ))}
      </Svg>
    </View>
  );
}
