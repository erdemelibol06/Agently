import React from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

export type IconName =
  | 'calendar'
  | 'grid'
  | 'check'
  | 'studio'
  | 'settings'
  | 'plus'
  | 'close'
  | 'trash'
  | 'chevronRight'
  | 'chevronLeft'
  | 'chevronUp'
  | 'chevronDown'
  | 'external'
  | 'image'
  | 'building'
  | 'share'
  | 'palette'
  | 'sparkle'
  | 'folder'
  | 'key'
  | 'info'
  | 'refresh'
  | 'play'
  | 'download'
  | 'home'
  | 'chart'
  | 'wallet'
  | 'more';

interface IconProps {
  name: IconName;
  size?: number;
  color: string;
  strokeWidth?: number;
}

/** Çizgi tabanlı, tek tip ikon seti. */
export function Icon({ name, size = 24, color, strokeWidth = 1.8 }: IconProps) {
  const p = { stroke: color, strokeWidth, fill: 'none', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityElementsHidden importantForAccessibility="no">
      {renderIcon(name, p)}
    </Svg>
  );
}

function renderIcon(name: IconName, p: Record<string, unknown>) {
  switch (name) {
    case 'play':
      return <Path d="M8 5.5v13a.8.8 0 0 0 1.2.7l10.4-6.5a.8.8 0 0 0 0-1.4L9.2 4.8A.8.8 0 0 0 8 5.5Z" {...p} />;
    case 'home':
      return <Path d="M4 10.5 12 4l8 6.5V19a1.5 1.5 0 0 1-1.5 1.5H15v-6h-6v6H5.5A1.5 1.5 0 0 1 4 19v-8.5Z" {...p} />;
    case 'more':
      return (
        <>
          <Circle cx={5.5} cy={12} r={1.4} {...p} fill={p.stroke as string} />
          <Circle cx={12} cy={12} r={1.4} {...p} fill={p.stroke as string} />
          <Circle cx={18.5} cy={12} r={1.4} {...p} fill={p.stroke as string} />
        </>
      );
    case 'chart':
      return <Path d="M4 20h16M7 16.5v-5M12 16.5V7M17 16.5v-8" {...p} />;
    case 'wallet':
      return (
        <>
          <Rect x={3.5} y={6} width={17} height={13.5} rx={3} {...p} />
          <Path d="M3.5 10h17M15.5 14.5h1.5M6 6l9.5-2.5a1.5 1.5 0 0 1 1.9 1.2L17.5 6" {...p} />
        </>
      );
    case 'download':
      return <Path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14" {...p} />;
    case 'calendar':
      return (
        <>
          <Rect x={3.5} y={5} width={17} height={15} rx={3} {...p} />
          <Path d="M3.5 10h17M8 3v4M16 3v4" {...p} />
        </>
      );
    case 'grid':
      return (
        <>
          <Rect x={3.5} y={3.5} width={7} height={7} rx={2} {...p} />
          <Rect x={13.5} y={3.5} width={7} height={7} rx={2} {...p} />
          <Rect x={3.5} y={13.5} width={7} height={7} rx={2} {...p} />
          <Rect x={13.5} y={13.5} width={7} height={7} rx={2} {...p} />
        </>
      );
    case 'check':
      return <Path d="M4 12.5l5 5L20 6.5" {...p} />;
    case 'studio':
      return (
        <>
          <Rect x={4} y={3.5} width={16} height={17} rx={2.5} {...p} />
          <Path d="M8 8h8M8 12h5" {...p} />
        </>
      );
    case 'settings':
      return (
        <>
          <Circle cx={12} cy={12} r={3} {...p} />
          <Path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8" {...p} />
        </>
      );
    case 'plus':
      return <Path d="M12 5v14M5 12h14" {...p} />;
    case 'close':
      return <Path d="M6 6l12 12M18 6L6 18" {...p} />;
    case 'trash':
      return <Path d="M4.5 7h15M10 11v6M14 11v6M6.5 7l1 12.5h9l1-12.5M9.5 7V4.5h5V7" {...p} />;
    case 'chevronRight':
      return <Path d="M9 6l6 6-6 6" {...p} />;
    case 'chevronLeft':
      return <Path d="M15 6l-6 6 6 6" {...p} />;
    case 'chevronUp':
      return <Path d="M6 15l6-6 6 6" {...p} />;
    case 'chevronDown':
      return <Path d="M6 9l6 6 6-6" {...p} />;
    case 'external':
      return <Path d="M14 4.5h5.5V10M19.5 4.5L11 13M17 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 4 18.5v-10A1.5 1.5 0 0 1 5.5 7H10" {...p} />;
    case 'image':
      return (
        <>
          <Rect x={3.5} y={4.5} width={17} height={15} rx={2.5} {...p} />
          <Circle cx={9} cy={10} r={1.6} {...p} />
          <Path d="M20.5 16l-5-5-8 8.5" {...p} />
        </>
      );
    case 'building':
      return <Path d="M4.5 20.5V5.5l8-2v17M12.5 8.5h7v12M3 20.5h18M7.5 8h2M7.5 11.5h2M7.5 15h2M15.5 12h1.5M15.5 15.5h1.5" {...p} />;
    case 'share':
      return <Path d="M12 15V3.5M7.5 8L12 3.5 16.5 8M5 12v6.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V12" {...p} />;
    case 'palette':
      return (
        <>
          <Path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.2 0 1.8-.9 1.4-1.9-.5-1.2.3-2.6 1.7-2.6h1.6a3.8 3.8 0 0 0 3.8-3.8C20.5 7.3 16.7 3.5 12 3.5z" {...p} />
          <Circle cx={8} cy={11} r={1} {...p} />
          <Circle cx={11.5} cy={7.5} r={1} {...p} />
          <Circle cx={15.5} cy={9} r={1} {...p} />
        </>
      );
    case 'sparkle':
      return <Path d="M12 3.5l1.9 5.1 5.1 1.9-5.1 1.9L12 17.5l-1.9-5.1L5 10.5l5.1-1.9L12 3.5zM18.5 16l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8.8-2.2z" {...p} />;
    case 'folder':
      return <Path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-10z" {...p} />;
    case 'key':
      return (
        <>
          <Circle cx={8} cy={15} r={4} {...p} />
          <Path d="M11 12l8.5-8.5M16.5 6.5l2 2M14.5 8.5l1.5 1.5" {...p} />
        </>
      );
    case 'info':
      return (
        <>
          <Circle cx={12} cy={12} r={8.5} {...p} />
          <Path d="M12 11v5.5M12 7.8v.2" {...p} />
        </>
      );
    case 'refresh':
      return <Path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" {...p} />;
  }
}
