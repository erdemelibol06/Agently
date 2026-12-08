import React, { useEffect, useState } from 'react';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Card, SwitchRow, TextField } from '@/components';
import { getTrendPrefs, saveTrendPrefs } from '@/features/trends/trendService';
import { BREAKING_HOURS, BREAKING_SOURCES, TOPIC_LABELS, TOPIC_ORDER, topicHint, type TrendPrefs, type TrendTopic } from '@/lib/trends';
import { SectionScaffold, type SectionProps } from './SectionScaffold';

/** Gündem: şehir ve takip edilen konular (son dakika, şehit, okul tatili, popüler kültür…). */
export function TrendSection({ chrome }: SectionProps) {
  const db = useSQLiteContext();
  const [prefs, setPrefs] = useState<TrendPrefs | null>(null);
  const [city, setCity] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getTrendPrefs(db).then((p) => {
      setPrefs(p);
      setCity(p.city);
    });
  }, [db]);

  if (!prefs) return null;
  const shownCity = city.trim() || prefs.city;

  const toggle = (k: TrendTopic, on: boolean) => setPrefs({ ...prefs, topics: on ? [...prefs.topics.filter((x) => x !== k), k] : prefs.topics.filter((x) => x !== k) });

  return (
    <SectionScaffold
      chrome={chrome}
      title="Gündem"
      subtitle="Gündem ekranı şehrinize ve seçtiğiniz konulara göre size özel haberleri ve paylaşım fikirlerini gösterir."
      onSubmit={async () => {
        const c = city.trim();
        if (!c) {
          setError('Şehrinizi yazın.');
          return false;
        }
        setError(null);
        await saveTrendPrefs(db, { ...prefs, city: c });
        return true;
      }}
    >
      <TextField label="Şehriniz" value={city} onChangeText={setCity} placeholder="ör. Ankara" error={error ?? undefined} returnKeyType="done" />
      <Card padded={false} style={{ overflow: 'hidden' }}>
        {TOPIC_ORDER.map((k, i) => (
          <SwitchRow
            key={k}
            title={k === 'sehir' ? shownCity : TOPIC_LABELS[k]}
            subtitle={topicHint(k, shownCity, BREAKING_SOURCES[prefs.breakingSource].name, BREAKING_HOURS)}
            value={prefs.topics.includes(k)}
            onValueChange={(v) => toggle(k, v)}
            last={i === TOPIC_ORDER.length - 1}
          />
        ))}
      </Card>
      <AppText variant="caption" color="textSecondary">
        Siyaset, ölüm ve suç haberleri hassas sayılır ve öne çıkarılmaz. Telefona bildirim için Gündem ekranındaki "Otomatik bildirim" bölümüne bakın; GitHub görevindeki şehir ayrıca GUNDEM_SEHIR ile ayarlanır. Bu ayarları sonradan Gündem ekranından değiştirebilirsiniz.
      </AppText>
    </SectionScaffold>
  );
}
