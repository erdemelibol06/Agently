import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';
import type { CardIcon } from '@/lib/templates/templates';

/** Telefonun önündeki WhatsApp simgesi (yeşil konuşma balonu ve ahize). */
export function WhatsAppGlyph({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M12 1.6a10.3 10.3 0 0 0-8.9 15.6L1.6 22.4l5.4-1.4A10.3 10.3 0 1 0 12 1.6z" fill="#25D366" />
      <Path
        d="M8.6 6.9c-.2-.5-.4-.5-.6-.5h-.6c-.2 0-.5.1-.8.4-.3.3-1 1-1 2.4s1 2.8 1.2 3c.1.2 2 3.2 5 4.4 2.5 1 3 .8 3.5.7.5-.1 1.8-.7 2-1.4.2-.7.2-1.3.2-1.4-.1-.1-.3-.2-.6-.4l-2.1-1c-.3-.1-.5-.2-.7.1-.2.3-.8 1-1 1.2-.2.2-.4.2-.7.1-.3-.2-1.3-.5-2.5-1.5-.9-.8-1.5-1.8-1.7-2.1-.2-.3 0-.5.1-.6l.5-.6c.2-.2.2-.3.3-.5.1-.2.1-.4 0-.6l-.9-2.1z"
        fill="#FFFFFF"
      />
    </Svg>
  );
}

const PATHS: Record<CardIcon, string[]> = {
  car: ['M5 16.5V12l1.8-4.6A2 2 0 0 1 8.7 6h6.6a2 2 0 0 1 1.9 1.4L19 12v4.5', 'M3.5 12.5h17v4a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1z', 'M7.5 15h.01M16.5 15h.01', 'M6 17.5V19M18 17.5V19'],
  home: ['M3.5 11 12 4l8.5 7', 'M5.5 9.5V20h13V9.5', 'M10 20v-5.5h4V20'],
  store: ['M4 9.5 5.5 4.5h13L20 9.5', 'M4 9.5a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0', 'M5.5 11.5V20h13v-8.5', 'M10 20v-5h4v5'],
  heart: ['M12 20s-7.5-4.4-7.5-10A4.3 4.3 0 0 1 12 7.3 4.3 4.3 0 0 1 19.5 10c0 5.6-7.5 10-7.5 10z', 'M8.5 12h2l1-2 1.5 4 1-2h1.5'],
  shield: ['M12 3.5 19 6v5.5c0 4.3-3 7.6-7 9-4-1.4-7-4.7-7-9V6z', 'M9 12l2.2 2.2L15.5 10'],
  briefcase: ['M4 8.5h16v10.5H4z', 'M9 8.5V6a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 6v2.5', 'M4 13h16', 'M11 13v1.5h2V13'],
  plane: ['M10.5 13.5 4 11l1.5-1.5 7 1 4-4a1.8 1.8 0 0 1 2.5 2.5l-4 4 1 7L14.5 21.5 12 15l-3 3v2.5L7.5 22 6.5 18.5 3 17.5 4.5 16H7z'],
  leaf: ['M5 19c0-8 5-13.5 14-14 0 9-5.5 14-14 14z', 'M5 19c3-4 6-6.5 9.5-8.5'],
  book: ['M4.5 5.5A2 2 0 0 1 6.5 4H19v14H6.5a2 2 0 0 0-2 2z', 'M4.5 20V5.5', 'M8.5 8h7M8.5 11h5'],
  star: ['M12 3.8l2.5 5.2 5.6.8-4 3.9 1 5.6-5.1-2.7-5.1 2.7 1-5.6-4-3.9 5.6-.8z'],
  users: ['M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', 'M3.5 19.5a5.5 5.5 0 0 1 11 0', 'M16 11a2.5 2.5 0 1 0 0-5', 'M17 14a4.5 4.5 0 0 1 3.5 4.5'],
  clock: ['M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17z', 'M12 7.5V12l3 2'],
  handshake: ['M3 11.5 6.5 8l3 1.5 2.5-1.5 2.5.5 3.5-.5 3 3', 'M3 11.5l5.5 5.5a1.3 1.3 0 0 0 1.9-1.9', 'M10 15.2l1.6 1.6a1.3 1.3 0 0 0 1.9-1.9', 'M13 14.5l1.2 1.2a1.3 1.3 0 0 0 1.9-1.9L12 9.8', 'M21 11.5l-3.5 3.5'],
  calendar: ['M4.5 6.5h15v13h-15z', 'M4.5 10.5h15', 'M8.5 4v4M15.5 4v4', 'M9.5 15l1.8 1.8 3.4-3.6'],
  umbrella: ['M3.5 12a8.5 8.5 0 0 1 17 0z', 'M12 12v6.5a2 2 0 0 1-4 0', 'M12 3.5V2.5'],
  paw: ['M12 20c-2.8 0-5-1.6-5-3.6 0-2 2.2-4.4 5-4.4s5 2.4 5 4.4-2.2 3.6-5 3.6z', 'M6 11.5a1.6 2 0 1 0 0-.01', 'M9.5 8a1.6 2 0 1 0 0-.01', 'M14.5 8a1.6 2 0 1 0 0-.01', 'M18 11.5a1.6 2 0 1 0 0-.01'],
  boat: ['M3.5 15.5h17l-2.5 4h-12z', 'M12 4v11.5', 'M12 5l6 8.5h-6', 'M12 7.5 7.5 13.5H12'],
  truck: ['M3 6.5h11v10H3z', 'M14 9.5h4l3 3.5v3.5h-7', 'M7 18.5a1.8 1.8 0 1 0 0-.01', 'M17.5 18.5a1.8 1.8 0 1 0 0-.01'],
  piggy: ['M5 12.5c0-3.5 3-6 7-6s7 2.5 7 6c0 1.8-.8 3.3-2 4.4V19.5h-2.5v-1.6a8 8 0 0 1-5 0v1.6H7v-2.6c-1.2-1-2-2.6-2-4.4z', 'M19 11.5h1.5', 'M10 6.8 9 4.5c1.4 0 2.6.6 3 1.8', 'M15.5 11h.01'],
  check: ['M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17z', 'M8.5 12.2l2.4 2.4 4.6-4.9'],
  phone: ['M6.5 3.5h3l1.5 4-2 1.5a11 11 0 0 0 6 6l1.5-2 4 1.5v3a2 2 0 0 1-2 2A16 16 0 0 1 4.5 5.5a2 2 0 0 1 2-2z'],
};

/** İkonlu bilgi kartındaki büyük çizgi ikon. */
export function CardGlyph({ icon, size, color }: { icon: CardIcon; size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {PATHS[icon].map((d) => (
        <Path key={d} d={d} stroke={color} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
      ))}
    </Svg>
  );
}

/** Karusel kapağındaki "kaydırın" oku. */
export function SwipeGlyph({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx="12" cy="12" r="10" stroke={color} strokeWidth={1.6} />
      <Path d="M10 8l4 4-4 4" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
