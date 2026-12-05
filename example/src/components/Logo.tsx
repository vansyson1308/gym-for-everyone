import { Canvas, Rect, RoundedRect } from '@shopify/react-native-skia';
import { colors } from '../theme';

/**
 * In-app version of the temporary launcher icon (see example/assets/icon/).
 * Geometry is expressed on the 108-unit adaptive-icon grid and scaled.
 */
export function Logo({ size = 96 }: { size?: number }) {
  const s = size / 108;
  const r = (x: number, y: number, w: number, h: number, c = 2) => (
    <RoundedRect
      x={x * s}
      y={y * s}
      width={w * s}
      height={h * s}
      r={c * s}
      color={colors.text}
    />
  );
  const canvasStyle = { width: size, height: size };
  return (
    <Canvas style={canvasStyle}>
      <RoundedRect
        x={0}
        y={0}
        width={size}
        height={size}
        r={24 * s}
        color={colors.primary}
      />
      <Rect
        x={36 * s}
        y={51 * s}
        width={36 * s}
        height={6 * s}
        color={colors.text}
      />
      {r(29, 38, 8, 32)}
      {r(22, 44, 7, 20)}
      {r(71, 38, 8, 32)}
      {r(79, 44, 7, 20)}
    </Canvas>
  );
}
