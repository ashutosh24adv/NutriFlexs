import React from 'react';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  LinearGradient,
  Path,
  Rect,
  Stop,
} from 'react-native-svg';
import type { UtensilType } from '../../services/meal-v2/types';
import { colors } from '../../theme/colors';

export interface UtensilSvgProps {
  unit: UtensilType;
  size?: number;
  fillFraction?: number;
  /** Optional accent tint for the food/liquid inside the vessel */
  fillColor?: string;
}

/**
 * Tactile editorial SVG illustrations for Indian kitchen utensils & measurement units.
 * Steel rim gradients + proportional food fill matching Smart Meal Logger V2 references.
 */
export const UtensilSvg: React.FC<UtensilSvgProps> = ({
  unit,
  size = 56,
  fillFraction = 1,
  fillColor = '#C46A2B',
}) => {
  const clampedFill = Math.max(0, Math.min(1, fillFraction));
  const idPrefix = `ut-${unit}-${Math.round(size)}`;

  if (unit === 'katori_small' || unit === 'katori_med' || unit === 'katori_large' || unit === 'bowl') {
    const scale =
      unit === 'katori_small' ? 0.78 : unit === 'katori_med' ? 0.92 : unit === 'katori_large' ? 1.04 : 1.06;
    const isTall = unit === 'bowl';
    const bowlTopY = isTall ? 24 : 26;
    const bowlBottomY = isTall ? 53 : 50;
    const rx = (isTall ? 23 : 21) * Math.min(1.05, scale);
    const ry = isTall ? 7.2 : 6.4;
    const cx = 32;
    const fillLift = (1 - clampedFill) * 9;
    const liquidCy = bowlTopY + 1 + fillLift * 0.55;
    const liquidRx = Math.max(8, rx - 3 - fillLift * 0.35);
    const liquidRy = Math.max(2.6, ry - 1.6 - fillLift * 0.14);

    return (
      <Svg width={size} height={size} viewBox="0 0 64 64">
        <Defs>
          <LinearGradient id={`${idPrefix}-steel`} x1="0%" y1="0%" x2="100%" y2="0%">
            <Stop offset="0%" stopColor="#94A099" />
            <Stop offset="28%" stopColor="#E4E9E5" />
            <Stop offset="55%" stopColor="#BCC6C0" />
            <Stop offset="82%" stopColor="#7C8781" />
            <Stop offset="100%" stopColor="#AEB8B2" />
          </LinearGradient>
          <LinearGradient id={`${idPrefix}-inside`} x1="0%" y1="0%" x2="0%" y2="100%">
            <Stop offset="0%" stopColor="#78827D" />
            <Stop offset="100%" stopColor="#C8D0CB" />
          </LinearGradient>
          <LinearGradient id={`${idPrefix}-curry`} x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor="#DC8438" />
            <Stop offset="55%" stopColor={fillColor} />
            <Stop offset="100%" stopColor="#8F4318" />
          </LinearGradient>
        </Defs>

        {/* Soft ground shadow */}
        <Ellipse cx={cx} cy={bowlBottomY + 2} rx={rx * 0.65} ry={3.2} fill="rgba(24,37,30,0.12)" />

        {/* Outer steel bowl body */}
        <Path
          d={`M ${cx - rx} ${bowlTopY} C ${cx - rx} ${bowlBottomY - 2}, ${cx - rx * 0.55} ${bowlBottomY}, ${cx} ${bowlBottomY} C ${cx + rx * 0.55} ${bowlBottomY}, ${cx + rx} ${bowlBottomY - 2}, ${cx + rx} ${bowlTopY} Z`}
          fill={`url(#${idPrefix}-steel)`}
          stroke="#6A756F"
          strokeWidth={1.1}
        />

        {/* Steel rim ellipse */}
        <Ellipse
          cx={cx}
          cy={bowlTopY}
          rx={rx}
          ry={ry}
          fill={`url(#${idPrefix}-inside)`}
          stroke="#6D7872"
          strokeWidth={1.2}
        />

        {/* Subtle lip highlight */}
        <Ellipse
          cx={cx}
          cy={bowlTopY}
          rx={rx - 1.5}
          ry={ry - 1.2}
          fill="none"
          stroke="#F4F7F5"
          strokeWidth={0.9}
          opacity={0.7}
        />

        {/* Warm dal/curry fill proportional to fillFraction */}
        {clampedFill > 0 && (
          <>
            <Ellipse
              cx={cx}
              cy={liquidCy}
              rx={liquidRx}
              ry={liquidRy}
              fill={`url(#${idPrefix}-curry)`}
            />
            {/* Creamy swirl & garnish */}
            <Path
              d={`M ${cx - liquidRx * 0.4} ${liquidCy} C ${cx - liquidRx * 0.1} ${liquidCy - liquidRy * 0.5}, ${cx + liquidRx * 0.25} ${liquidCy + liquidRy * 0.45}, ${cx + liquidRx * 0.42} ${liquidCy - 0.5}`}
              stroke="#FDF6E4"
              strokeWidth={1.25}
              strokeLinecap="round"
              fill="none"
              opacity={0.8}
            />
            <Circle cx={cx - 1} cy={liquidCy - 0.5} r={1.4} fill={colors.primary} opacity={0.9} />
            <Circle cx={cx + 2.5} cy={liquidCy + 0.8} r={1.1} fill="#3F7D3C" opacity={0.85} />
          </>
        )}

        {/* Base foot ring */}
        <Path
          d={`M ${cx - rx * 0.38} ${bowlBottomY - 0.5} Q ${cx} ${bowlBottomY + 2.5} ${cx + rx * 0.38} ${bowlBottomY - 0.5}`}
          stroke="#626D67"
          strokeWidth={1.2}
          fill="none"
          opacity={0.7}
        />
      </Svg>
    );
  }

  if (unit === 'plate' || unit === 'half_plate') {
    const isHalf = unit === 'half_plate';
    return (
      <Svg width={size} height={size} viewBox="0 0 64 64">
        <Defs>
          <LinearGradient id={`${idPrefix}-plate`} x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor="#EFF2F0" />
            <Stop offset="50%" stopColor="#CBD4CE" />
            <Stop offset="100%" stopColor="#9DA8A2" />
          </LinearGradient>
        </Defs>
        <Ellipse cx={32} cy={43} rx={24} ry={6.5} fill="rgba(24,37,30,0.11)" />
        <Ellipse cx={32} cy={34} rx={26} ry={13.5} fill={`url(#${idPrefix}-plate)`} stroke="#6E7973" strokeWidth={1.2} />
        <Ellipse cx={32} cy={33.5} rx={20} ry={9.8} fill="#F7F9F7" stroke="#A6B1AB" strokeWidth={0.9} />
        {isHalf ? (
          <Path
            d="M 14 33.5 A 18 8.5 0 0 1 32 25 L 32 42 A 18 8.5 0 0 1 14 33.5 Z"
            fill="#E3CFA0"
            stroke="#B68B3C"
            strokeWidth={0.8}
          />
        ) : (
          <>
            <Ellipse cx={25} cy={34.5} rx={9} ry={5.2} fill="#E6CFA0" stroke="#B68B3C" strokeWidth={0.8} />
            <Ellipse cx={39} cy={32} rx={7} ry={4.3} fill={fillColor} opacity={0.9} />
            <Circle cx={39} cy={32} r={1.6} fill="#FDF6E4" opacity={0.8} />
            <Circle cx={42} cy={38} r={3.5} fill="#A6D86E" opacity={0.85} />
          </>
        )}
      </Svg>
    );
  }

  if (unit === 'piece') {
    return (
      <Svg width={size} height={size} viewBox="0 0 64 64">
        <Ellipse cx={32} cy={46} rx={18} ry={4} fill="rgba(24,37,30,0.1)" />
        {/* Warm golden roti / flatbread disc */}
        <Ellipse cx={32} cy={33} rx={21} ry={15} fill="#D9B077" stroke="#A6763C" strokeWidth={1.3} />
        <Ellipse cx={31.5} cy={32.2} rx={18} ry={12.3} fill="#E7C693" />
        {/* Char spots */}
        <Circle cx={24} cy={29} r={2.2} fill="#8C5828" opacity={0.55} />
        <Circle cx={37} cy={27} r={1.8} fill="#8C5828" opacity={0.45} />
        <Circle cx={34} cy={37} r={2.6} fill="#8C5828" opacity={0.5} />
        <Circle cx={26} cy={38} r={1.4} fill="#8C5828" opacity={0.45} />
        <Circle cx={41} cy={34} r={1.5} fill="#8C5828" opacity={0.4} />
      </Svg>
    );
  }

  if (unit === 'glass') {
    const liquidHeight = 28 * clampedFill;
    const liquidTop = 48 - liquidHeight;
    return (
      <Svg width={size} height={size} viewBox="0 0 64 64">
        <Defs>
          <LinearGradient id={`${idPrefix}-glass`} x1="0%" y1="0%" x2="100%" y2="0%">
            <Stop offset="0%" stopColor="#DDEAF0" stopOpacity={0.7} />
            <Stop offset="35%" stopColor="#FFFFFF" stopOpacity={0.85} />
            <Stop offset="100%" stopColor="#C1D5DE" stopOpacity={0.65} />
          </LinearGradient>
        </Defs>
        <Ellipse cx={32} cy={52} rx={12} ry={3} fill="rgba(24,37,30,0.1)" />
        <Path
          d="M 20 14 L 23 49 Q 32 52 41 49 L 44 14 Z"
          fill={`url(#${idPrefix}-glass)`}
          stroke="#7B939E"
          strokeWidth={1.3}
        />
        {clampedFill > 0 && (
          <Path
            d={`M ${20 + (48 - liquidTop) * -0.02 + 1.8} ${liquidTop} L 23.8 48 Q 32 50.4 40.2 48 L ${42.2} ${liquidTop} Z`}
            fill="#F4E9CE"
            opacity={0.92}
          />
        )}
        <Ellipse cx={32} cy={14} rx={12} ry={3.2} fill="#EDF5F8" stroke="#7B939E" strokeWidth={1.2} />
        <Path d="M 24 19 L 25.5 44" stroke="#FFFFFF" strokeWidth={1.8} strokeLinecap="round" opacity={0.7} />
      </Svg>
    );
  }

  if (unit === 'cup') {
    const liquidTop = 26 + (1 - clampedFill) * 14;
    return (
      <Svg width={size} height={size} viewBox="0 0 64 64">
        <Ellipse cx={30} cy={50} rx={14} ry={3.2} fill="rgba(24,37,30,0.1)" />
        {/* Handle */}
        <Path
          d="M 43 27 C 52 27, 52 42, 42 42"
          fill="none"
          stroke="#8C9991"
          strokeWidth={3.2}
          strokeLinecap="round"
        />
        {/* Ceramic mug body */}
        <Path
          d="M 16 23 L 18 45 C 19 49, 41 49, 42 45 L 44 23 Z"
          fill="#FFFFFF"
          stroke="#7B8780"
          strokeWidth={1.3}
        />
        <Ellipse cx={30} cy={23} rx={14} ry={4.2} fill="#E6EAE7" stroke="#7B8780" strokeWidth={1.2} />
        {clampedFill > 0 && (
          <Ellipse cx={30} cy={Math.min(24.5, liquidTop - 1)} rx={12} ry={3.1} fill="#8C5934" />
        )}
        {/* Steam curl */}
        <Path d="M 26 17 C 24 13, 28 11, 26 8" stroke="#9EA9A2" strokeWidth={1.2} fill="none" strokeLinecap="round" />
        <Path d="M 33 17 C 35 13, 31 11, 33 8" stroke="#9EA9A2" strokeWidth={1.2} fill="none" strokeLinecap="round" />
      </Svg>
    );
  }

  if (unit === 'tsp' || unit === 'tbsp') {
    const isBig = unit === 'tbsp';
    return (
      <Svg width={size} height={size} viewBox="0 0 64 64">
        <Defs>
          <LinearGradient id={`${idPrefix}-spoon`} x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor="#E6EBE8" />
            <Stop offset="50%" stopColor="#B8C2BC" />
            <Stop offset="100%" stopColor="#7C8781" />
          </LinearGradient>
        </Defs>
        <Path
          d="M 31 29 L 49 12"
          stroke={`url(#${idPrefix}-spoon)`}
          strokeWidth={isBig ? 5 : 3.6}
          strokeLinecap="round"
        />
        <Path
          d="M 31 29 L 49 12"
          stroke="#6F7A74"
          strokeWidth={0.9}
          strokeLinecap="round"
        />
        <Ellipse
          cx={23}
          cy={38}
          rx={isBig ? 13 : 9.5}
          ry={isBig ? 8.2 : 6}
          transform="rotate(-38 23 38)"
          fill={`url(#${idPrefix}-spoon)`}
          stroke="#65706A"
          strokeWidth={1.2}
        />
        <Ellipse
          cx={23}
          cy={38}
          rx={isBig ? 9.5 : 6.8}
          ry={isBig ? 5.6 : 3.8}
          transform="rotate(-38 23 38)"
          fill="#E5B95C"
          opacity={0.75 * clampedFill + 0.15}
        />
      </Svg>
    );
  }

  if (unit === 'ladle') {
    return (
      <Svg width={size} height={size} viewBox="0 0 64 64">
        <Path d="M 35 31 L 52 10" stroke="#7A857F" strokeWidth={4} strokeLinecap="round" />
        <Path d="M 35 31 L 52 10" stroke="#D2DAD5" strokeWidth={2} strokeLinecap="round" />
        <Path
          d="M 12 34 C 12 49, 38 49, 38 34 Z"
          fill="#BCC6C0"
          stroke="#636E68"
          strokeWidth={1.3}
        />
        <Ellipse cx={25} cy={34} rx={13} ry={4.6} fill="#9BA6A0" stroke="#636E68" strokeWidth={1.1} />
        <Ellipse cx={25} cy={34.5} rx={10.5} ry={3.2} fill={fillColor} />
      </Svg>
    );
  }

  if (unit === 'scoop') {
    return (
      <Svg width={size} height={size} viewBox="0 0 64 64">
        <Path d="M 36 33 L 52 20" stroke={colors.primary} strokeWidth={5.5} strokeLinecap="round" />
        <Path
          d="M 14 28 L 16 44 C 17 50, 35 50, 36 44 L 38 28 Z"
          fill={colors.brandGreenLight}
          stroke={colors.primary}
          strokeWidth={1.4}
        />
        <Ellipse cx={26} cy={28} rx={12} ry={4.5} fill="#E6D2B5" stroke={colors.primary} strokeWidth={1.2} />
        <Path d="M 17 27 Q 26 19 35 27" fill="#E6D2B5" opacity={0.95} />
      </Svg>
    );
  }

  if (unit === 'ml') {
    const levelY = 48 - 26 * clampedFill;
    return (
      <Svg width={size} height={size} viewBox="0 0 64 64">
        <Rect x={19} y={14} width={26} height={36} rx={4} fill="#F1F6F9" stroke="#6F8A96" strokeWidth={1.4} />
        {clampedFill > 0 && (
          <Rect x={20.5} y={levelY} width={23} height={49 - levelY} rx={2.5} fill="#BFE2F5" />
        )}
        <Path d="M 20 22 H 27 M 20 29 H 29 M 20 36 H 27 M 20 43 H 29" stroke="#5E7B88" strokeWidth={1.3} strokeLinecap="round" />
      </Svg>
    );
  }

  // 'g' — clean kitchen scale icon
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Path d="M 16 20 H 48" stroke="#6B7670" strokeWidth={3} strokeLinecap="round" />
      <Rect x={28} y={20} width={8} height={6} fill="#9BA6A0" />
      <Rect x={14} y={26} width={36} height={24} rx={8} fill={colors.brandGreenSoft} stroke={colors.primary} strokeWidth={1.4} />
      <Circle cx={32} cy={38} r={8.5} fill="#FFFFFF" stroke={colors.primary} strokeWidth={1.3} />
      <Path d="M 32 38 L 36 34" stroke={colors.rewardsGold} strokeWidth={2} strokeLinecap="round" />
      <Circle cx={32} cy={38} r={1.8} fill={colors.primary} />
    </Svg>
  );
};

/**
 * Hand-drawn warm gold underline accent matching Smart Meal Logger V2 references.
 */
export const GoldUnderlineSvg: React.FC<{ width?: number; height?: number }> = ({
  width = 64,
  height = 8,
}) => (
  <Svg width={width} height={height} viewBox="0 0 64 8">
    <Path
      d="M 2 5.5 C 18 2, 42 2.2, 62 4.8"
      stroke="#D4A63A"
      strokeWidth={3.2}
      strokeLinecap="round"
      fill="none"
    />
  </Svg>
);

/**
 * Subtle sage botanical leaf cluster accent for header corners.
 */
export const LeafAccentSvg: React.FC<{ size?: number; opacity?: number }> = ({
  size = 64,
  opacity = 0.55,
}) => (
  <Svg width={size} height={size} viewBox="0 0 72 72" opacity={opacity}>
    <Path
      d="M 66 8 C 44 10, 32 24, 34 40 C 50 40, 64 28, 66 8 Z"
      fill="#CFE0BE"
    />
    <Path d="M 64 10 C 52 22, 43 30, 35 39" stroke="#A6C18D" strokeWidth={1.2} fill="none" />
    <Path
      d="M 52 44 C 36 40, 22 48, 18 62 C 32 62, 46 56, 52 44 Z"
      fill="#DFEBD2"
    />
    <Path d="M 49 46 C 39 51, 29 56, 20 61" stroke="#B6CEA0" strokeWidth={1.1} fill="none" />
  </Svg>
);
