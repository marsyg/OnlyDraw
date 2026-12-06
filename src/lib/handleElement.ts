import {
  actionType,
  elementType,
  point,
  OnlyDrawElement,
  Stroke,
} from '@/types/type';
import { nanoid } from 'nanoid';

import { ElementOptions } from '@/types/type';
type DrawArgs = {
  action: actionType;
  options: ElementOptions;
  element: elementType | null;
  startPoint: point;
  endPoint: point;
  stroke?: Stroke;
};
export const handleDrawElement = ({
  action,
  element,
  startPoint,
  endPoint,
  options,
  stroke,
}: DrawArgs): OnlyDrawElement | null => {
  if (action !== actionType.Drawing) return null;
  const seed = Math.floor(Math.random() * 2 ** 31).toString();
  const baseProperties = {
    id: nanoid(),
    x: startPoint[0],
    y: startPoint[1],
    width: endPoint[0] - startPoint[0],
    height: endPoint[1] - startPoint[1],
    isDeleted: false,
    seed: seed,
    strokeColor: options.strokeColor || '#1e293b',
    strokeWidth: options.strokeWidth ?? 2,
    roughness: options.roughness ?? 0,
    opacity: options.opacity ?? 1,
    hasShadow: options.hasShadow ?? false,
    angle: options.angle ?? 0,
    rotationAxis: options.rotationAxis ?? 'center',
  };
  switch (element) {
    case elementType.Rectangle:
      return {
        ...baseProperties,
        type: elementType.Rectangle,
        fillColor: options.fillColor,
        isFillTransparent: options.isFillTransparent ?? true,
        fillStyle: options.fillStyle,
        fillWeight: options.fillWeight,
        boundaryStyle: options.boundaryStyle,
      };

    case elementType.Diamond:
      return {
        ...baseProperties,
        type: elementType.Diamond,
        fillColor: options.fillColor,
        isFillTransparent: options.isFillTransparent ?? true,
        fillStyle: options.fillStyle,
        fillWeight: options.fillWeight,
        boundaryStyle: options.boundaryStyle,
      };

    case elementType.RoundedRect:
      return {
        ...baseProperties,
        type: elementType.RoundedRect,
        fillColor: options.fillColor,
        isFillTransparent: options.isFillTransparent ?? true,
        fillStyle: options.fillStyle,
        fillWeight: options.fillWeight,
        boundaryStyle: options.boundaryStyle,
      };

    case elementType.Line:
      return {
        ...baseProperties,
        type: elementType.Line,
        boundaryStyle: options.boundaryStyle,
      };

    case elementType.Arrow:
      return {
        ...baseProperties,
        type: elementType.Arrow,
        boundaryStyle: options.boundaryStyle,
        isTwoWay: false,
        startBinding: options.startBinding || null,
        endBinding: options.endBinding || null,
        routing: options.routing || 'straight',
        controlPoint: options.controlPoint || null,
      };

    case elementType.ArrowTwoWay:
      return {
        ...baseProperties,
        type: elementType.ArrowTwoWay,
        boundaryStyle: options.boundaryStyle,
        isTwoWay: true,
        startBinding: options.startBinding || null,
        endBinding: options.endBinding || null,
        routing: options.routing || 'straight',
        controlPoint: options.controlPoint || null,
      };

    case elementType.Ellipse:
      return {
        ...baseProperties,
        type: elementType.Ellipse,
        fillColor: options.fillColor,
        isFillTransparent: options.isFillTransparent ?? true,
        fillStyle: options.fillStyle,
        fillWeight: options.fillWeight,
        boundaryStyle: options.boundaryStyle,
      };

    case elementType.Freehand:
      if (!stroke) return null;
      return {
        ...baseProperties,
        type: elementType.Freehand,
        stroke: stroke,
        penPreset: options.penPreset ?? 'pen',
        isStrokeComplete: options.isStrokeComplete ?? false,
      };

    case elementType.Text:
      return {
        ...baseProperties,
        type: elementType.Text,
        text: options.text ?? '',
        fontSize: options.fontSize ?? 24,
        fontFamily: options.fontFamily ?? 'sans-serif',
        textAlign: options.textAlign ?? 'left',
        fillColor: options.fillColor || options.strokeColor || '#1e293b',
        lineHeight: 1.4,
        width: Math.max(60, Math.abs(endPoint[0] - startPoint[0]) || 120),
        height: Math.max(30, Math.abs(endPoint[1] - startPoint[1]) || 36),
      };

    default:
      return null;
  }
};
