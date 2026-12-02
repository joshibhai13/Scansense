import React, { useMemo, useRef } from 'react';
import { GestureResponderEvent, StyleSheet, View } from 'react-native';
import Svg, { Circle, Polygon } from 'react-native-svg';

import { DocumentCorners, NormalizedPoint } from '@/types/scan';
import { clampNormalized } from '@/utils/validation';

export interface RenderedImageBounds {
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
}

interface InteractiveCornerOverlayProps {
  containerWidth: number;
  containerHeight: number;
  imageWidth: number;
  imageHeight: number;
  corners: DocumentCorners;
  onChangeCorners: (next: DocumentCorners) => void;
}

type CornerKey = keyof DocumentCorners;
const CORNER_KEYS: CornerKey[] = [
  'topLeft',
  'topRight',
  'bottomRight',
  'bottomLeft',
];

export function computeContainedImageBounds(
  containerWidth: number,
  containerHeight: number,
  imageWidth: number,
  imageHeight: number
): RenderedImageBounds {
  if (
    containerWidth <= 0 ||
    containerHeight <= 0 ||
    imageWidth <= 0 ||
    imageHeight <= 0
  ) {
    return { offsetX: 0, offsetY: 0, width: containerWidth, height: containerHeight };
  }
  const containerRatio = containerWidth / containerHeight;
  const imageRatio = imageWidth / imageHeight;

  if (imageRatio > containerRatio) {
    const renderedHeight = containerWidth / imageRatio;
    return {
      offsetX: 0,
      offsetY: (containerHeight - renderedHeight) / 2,
      width: containerWidth,
      height: renderedHeight,
    };
  }
  const renderedWidth = containerHeight * imageRatio;
  return {
    offsetX: (containerWidth - renderedWidth) / 2,
    offsetY: 0,
    width: renderedWidth,
    height: containerHeight,
  };
}

interface HandleProps {
  cornerKey: CornerKey;
  pixelX: number;
  pixelY: number;
  bounds: RenderedImageBounds;
  corners: DocumentCorners;
  onChangeCorners: (next: DocumentCorners) => void;
}

function CornerHandle({
  cornerKey,
  pixelX,
  pixelY,
  bounds,
  corners,
  onChangeCorners,
}: HandleProps) {
  const dragStartRef = useRef<{
    pageX: number;
    pageY: number;
    originCorner: NormalizedPoint;
  } | null>(null);

  const handleGrant = (e: GestureResponderEvent) => {
    dragStartRef.current = {
      pageX: e.nativeEvent.pageX,
      pageY: e.nativeEvent.pageY,
      originCorner: { ...corners[cornerKey] },
    };
  };

  const handleMove = (e: GestureResponderEvent) => {
    const start = dragStartRef.current;
    if (!start || bounds.width <= 0 || bounds.height <= 0) return;

    const dx = (e.nativeEvent.pageX - start.pageX) / bounds.width;
    const dy = (e.nativeEvent.pageY - start.pageY) / bounds.height;

    onChangeCorners({
      ...corners,
      [cornerKey]: {
        x: clampNormalized(start.originCorner.x + dx),
        y: clampNormalized(start.originCorner.y + dy),
      },
    });
  };

  return (
    <View
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={handleGrant}
      onResponderMove={handleMove}
      onResponderRelease={() => {
        dragStartRef.current = null;
      }}
      style={[
        styles.handleTouchTarget,
        {
          left: pixelX - 22,
          top: pixelY - 22,
        },
      ]}
    >
      <View style={styles.handleOuter}>
        <View style={styles.handleInner} />
      </View>
    </View>
  );
}

export function InteractiveCornerOverlay({
  containerWidth,
  containerHeight,
  imageWidth,
  imageHeight,
  corners,
  onChangeCorners,
}: InteractiveCornerOverlayProps) {
  const bounds = useMemo(
    () =>
      computeContainedImageBounds(
        containerWidth,
        containerHeight,
        imageWidth,
        imageHeight
      ),
    [containerHeight, containerWidth, imageHeight, imageWidth]
  );

  if (containerWidth <= 0 || containerHeight <= 0 || bounds.width <= 0) {
    return null;
  }

  const toPixel = (pt: NormalizedPoint) => ({
    x: bounds.offsetX + pt.x * bounds.width,
    y: bounds.offsetY + pt.y * bounds.height,
  });

  const pixelCorners = {
    topLeft: toPixel(corners.topLeft),
    topRight: toPixel(corners.topRight),
    bottomRight: toPixel(corners.bottomRight),
    bottomLeft: toPixel(corners.bottomLeft),
  };

  const pointsString = CORNER_KEYS.map(
    (k) => `${pixelCorners[k].x.toFixed(1)},${pixelCorners[k].y.toFixed(1)}`
  ).join(' ');

  return (
    <View style={StyleSheet.absoluteFill}>
      <Svg
        width={containerWidth}
        height={containerHeight}
        pointerEvents="none"
      >
        <Polygon
          points={pointsString}
          fill="rgba(10, 132, 255, 0.14)"
          stroke="#0A84FF"
          strokeWidth={2.5}
          strokeLinejoin="round"
        />
        {CORNER_KEYS.map((k) => (
          <Circle
            key={k}
            cx={pixelCorners[k].x}
            cy={pixelCorners[k].y}
            r={5}
            fill="#0A84FF"
          />
        ))}
      </Svg>

      {CORNER_KEYS.map((key) => (
        <CornerHandle
          key={key}
          cornerKey={key}
          pixelX={pixelCorners[key].x}
          pixelY={pixelCorners[key].y}
          bounds={bounds}
          corners={corners}
          onChangeCorners={onChangeCorners}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  handleTouchTarget: {
    position: 'absolute',
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  handleOuter: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(10, 132, 255, 0.28)',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.3,
    shadowRadius: 3,
  },
  handleInner: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#0A84FF',
  },
});
