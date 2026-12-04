import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import { AlbumDetail } from '@/features/profile/AlbumDetail';

export default function AlbumScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const albumId = Number(id);
  if (!Number.isFinite(albumId)) return null;
  return <AlbumDetail albumId={albumId} />;
}
