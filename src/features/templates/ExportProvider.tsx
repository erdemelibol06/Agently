import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { StyleSheet, View, type HostInstance } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import { importFile } from '@/lib/media';
import { PostCanvas, type Brand } from './PostCanvas';
import { StoryCanvas } from './StoryCanvas';
import { IntroCanvas } from '@/features/intro/IntroCanvas';
import type { IntroLayout } from '@/lib/intro';
import type { Headline, TemplateId, TemplatePrefs } from '@/lib/templates/templates';

/**
 * Şablonlu görseli 1080×1350 (intro kartında 1080×1920) JPEG olarak kaydeder. Görünmeyen bir tuvalde çizilip yakalanır
 * (uygulama ekranlarının arkasında kalır). Aynı anda tek iş yapılır.
 */

export interface ExportJob {
  imageUri: string | null;
  template: TemplateId;
  prefs: TemplatePrefs;
  brand: Brand;
  headline: Headline;
  /** "story": 1080×1920 hikâye çıktısı. */
  format?: 'post' | 'story';
}

/** 9:16 intro kartı (1080×1920). */
export interface IntroExportJob {
  kind: 'intro';
  imageUri: string | null;
  layout: IntroLayout;
  brand: Brand;
  slogan: string;
  plate?: import('@/lib/templates/templates').LogoPlate;
}

type AnyJob = ExportJob | IntroExportJob;
type Exporter = (job: AnyJob) => Promise<string>;
const isIntro = (j: AnyJob): j is IntroExportJob => 'kind' in j && j.kind === 'intro';

const Ctx = createContext<Exporter | null>(null);

interface Running {
  job: AnyJob;
  resolve: (name: string) => void;
  reject: (e: unknown) => void;
}

const CANVAS_W = 360;

export function ExportProvider({ children }: { children: React.ReactNode }) {
  const [running, setRunning] = useState<Running | null>(null);
  const [loaded, setLoaded] = useState(false);
  const queue = useRef<Running[]>([]);
  const ref = useRef<HostInstance>(null);

  const next = useCallback(() => {
    setLoaded(false);
    setRunning(queue.current.shift() ?? null);
  }, []);

  const exporter = useCallback<Exporter>(
    (job) =>
      new Promise<string>((resolve, reject) => {
        queue.current.push({ job, resolve, reject });
        setRunning((cur) => cur ?? queue.current.shift() ?? null);
      }),
    [],
  );

  useEffect(() => {
    if (!running) return;
    let done = false;
    const capture = async () => {
      if (done) return;
      done = true;
      try {
        const intro = isIntro(running.job);
        const story = !intro && (running.job as ExportJob).format === 'story';
        const uri = await captureRef(ref, { format: 'jpg', quality: 0.92, width: 1080, height: intro || story ? 1920 : 1350, result: 'tmpfile' });
        running.resolve(await importFile(uri, intro ? 'intro' : story ? 'story' : 'post'));
      } catch (e) {
        running.reject(e);
      } finally {
        next();
      }
    };
    // Görsel yüklenince (logonun da yüklenmesi için kısa bir bekleme ile) yakala; en geç 8 sn.
    const ready = loaded || !running.job.imageUri;
    const timer = setTimeout(capture, ready ? 350 : 8000);
    return () => clearTimeout(timer);
  }, [running, loaded, next]);

  return (
    <Ctx.Provider value={exporter}>
      <View style={styles.flex}>
        {running ? (
          <View ref={ref} collapsable={false} pointerEvents="none" style={styles.hidden}>
            {isIntro(running.job) ? (
              <IntroCanvas width={CANVAS_W} {...running.job} onImageLoad={() => setLoaded(true)} />
            ) : running.job.format === 'story' ? (
              <StoryCanvas width={CANVAS_W} {...running.job} onImageLoad={() => setLoaded(true)} />
            ) : (
              <PostCanvas width={CANVAS_W} {...running.job} onImageLoad={() => setLoaded(true)} />
            )}
          </View>
        ) : null}
        <View style={[StyleSheet.absoluteFill]}>{children}</View>
      </View>
    </Ctx.Provider>
  );
}

export function useExporter(): Exporter {
  const e = useContext(Ctx);
  if (!e) throw new Error('ExportProvider eksik');
  return e;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hidden: { position: 'absolute', left: 0, top: 0, width: CANVAS_W },
});
