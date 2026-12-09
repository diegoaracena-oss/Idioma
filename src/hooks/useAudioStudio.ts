import { useCallback, useEffect, useRef, useState } from 'react';
import type { TargetLanguage } from '../types/learning';

export type AudioSpeed = 'normal' | 'slow';

function base64ToBlobUrl(base64: string, mimeType: string): string {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType });
  return URL.createObjectURL(blob);
}

export function useAudioStudio() {
  const cacheRef = useRef<Map<string, string>>(new Map());
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playingKey, setPlayingKey] = useState<string | null>(null);
  const [loadingKey, setLoadingKey] = useState<string | null>(null);
  const [audioError, setAudioError] = useState<string | null>(null);

  useEffect(() => {
    const cache = cacheRef.current;
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      cache.forEach((url) => URL.revokeObjectURL(url));
      cache.clear();
    };
  }, []);

  const stopAudio = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    setPlayingKey(null);
  }, []);

  const playPhrase = useCallback(
    async (text: string, language: TargetLanguage, speed: AudioSpeed = 'normal', customKey?: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      const key = customKey || `${language}:${speed}:${trimmed}`;

      if (playingKey === key) {
        stopAudio();
        return;
      }

      stopAudio();
      setAudioError(null);

      try {
        let blobUrl = cacheRef.current.get(key);
        if (!blobUrl) {
          setLoadingKey(key);
          const res = await fetch('/api/audio/tts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: trimmed, language, speed }),
          });
          const data = await res.json();
          if (!res.ok) {
            throw new Error(data.error || 'No se pudo generar el audio nativo.');
          }
          blobUrl = base64ToBlobUrl(data.audioBase64, data.mimeType || 'audio/wav');
          cacheRef.current.set(key, blobUrl);
        }

        const audio = new Audio(blobUrl);
        audioRef.current = audio;
        setLoadingKey(null);
        setPlayingKey(key);

        audio.onended = () => {
          setPlayingKey((curr) => (curr === key ? null : curr));
        };
        audio.onerror = () => {
          setPlayingKey(null);
          setAudioError('No se pudo reproducir el archivo de audio.');
        };

        await audio.play();
      } catch (err) {
        setLoadingKey(null);
        setPlayingKey(null);
        setAudioError(err instanceof Error ? err.message : 'Error al reproducir audio.');
      }
    },
    [playingKey, stopAudio]
  );

  return {
    playPhrase,
    stopAudio,
    playingKey,
    loadingKey,
    audioError,
    clearAudioError: () => setAudioError(null),
  };
}
