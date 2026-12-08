import React, { useCallback, useState } from "react";
import {
  Alert,
  Linking,
  ScrollView,
  useWindowDimensions,
  View,
} from "react-native";
import * as Clipboard from "expo-clipboard";
import { Image } from "expo-image";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { AppText, Badge, Button, Card, Screen } from "@/components";
import {
  getPastPost,
  listPastPosts,
  removePastPost,
  type PastPost,
} from "@/features/social/historyService";
import { mediaUri, saveToPhotos } from "@/lib/media";
import { groupPastPosts, pastDate } from "@/lib/social/history";
import { useTheme } from "@/theme";

/** Geçmiş paylaşımın ayrıntısı: görseller, metin ve hashtagler; kopyalama ve Fotoğraflar'a kaydetme. */
export default function PastPostScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const db = useSQLiteContext();
  const t = useTheme();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const [post, setPost] = useState<PastPost | null>(null);
  // Aynı paylaşımın diğer platformdaki kaydı da (varsa) birlikte gösterilir.
  const [siblings, setSiblings] = useState<PastPost[]>([]);
  const [copied, setCopied] = useState<"text" | "tags" | null>(null);

  useFocusEffect(
    useCallback(() => {
      (async () => {
        const [p, all] = await Promise.all([
          getPastPost(db, String(id)),
          listPastPosts(db),
        ]);
        setPost(p);
        const g = groupPastPosts(all).find((x) =>
          x.posts.some((o) => o.id === String(id)),
        );
        setSiblings(g ? g.posts : p ? [p] : []);
      })();
    }, [db, id]),
  );

  if (!post) return null;
  const slideW = width - t.sizes.screenPadding * 2;
  const nameOf = (pl: PastPost["platform"]) =>
    pl === "instagram" ? "Instagram" : "Facebook";
  const all =
    siblings.length > 0
      ? [...siblings].sort((a, b) => (a.platform < b.platform ? -1 : 1))
      : [post];
  const platform = all.map((x) => nameOf(x.platform)).join(" ve ");

  const copy = async (what: "text" | "tags") => {
    const tags = post.hashtags.join(" ");
    await Clipboard.setStringAsync(
      what === "tags" ? tags : [post.body, tags].filter(Boolean).join("\n\n"),
    );
    setCopied(what);
    setTimeout(() => setCopied(null), 2000);
  };

  const save = async () => {
    const r = await saveToPhotos(post.files);
    if (r === "denied")
      Alert.alert(
        "İzin gerekli",
        "Görselleri kaydetmek için Ayarlar > Agently > Fotoğraflar iznini açın.",
      );
    else
      Alert.alert(
        "Kaydedildi",
        post.files.length > 1
          ? `${post.files.length} görsel Fotoğraflar'a kaydedildi.`
          : "Görsel Fotoğraflar'a kaydedildi.",
      );
  };

  const remove = () =>
    Alert.alert(
      "Uygulamadan kaldırılsın mı?",
      `Bu kayıt yalnızca uygulamadan silinir; ${platform} gönderisine dokunulmaz.`,
      [
        { text: "Vazgeç", style: "cancel" },
        {
          text: "Kaldır",
          style: "destructive",
          onPress: async () => {
            for (const x of all) await removePastPost(db, x.id);
            router.back();
          },
        },
      ],
    );

  return (
    <Screen
      title={all.length > 1 ? "Paylaşım" : `${platform} paylaşımı`}
      subtitle={pastDate(post.createdAt)}
      hasNativeHeader
      headerRight={
        <View style={{ flexDirection: "row", gap: 4 }}>
          {all.map((x) => (
            <Badge
              key={x.id}
              label={nameOf(x.platform)}
              tone={x.platform === "instagram" ? "warning" : "info"}
            />
          ))}
        </View>
      }
    >
      <View style={{ gap: t.spacing.lg }}>
        {post.files.length > 0 ? (
          <View style={{ gap: t.spacing.xs }}>
            <ScrollView
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              style={{ borderRadius: t.radius.lg }}
            >
              {post.files.map((f) => (
                <Image
                  key={f}
                  source={{ uri: mediaUri(f) }}
                  style={{
                    width: slideW,
                    aspectRatio: 4 / 5,
                    backgroundColor: t.colors.surfaceMuted,
                  }}
                  contentFit="contain"
                />
              ))}
            </ScrollView>
            {post.files.length > 1 || post.isVideo ? (
              <AppText variant="caption" color="textTertiary" align="center">
                {post.isVideo
                  ? "Video · kapak görseli gösteriliyor"
                  : `${post.files.length} görsel · kaydırarak bakın`}
              </AppText>
            ) : null}
          </View>
        ) : null}

        <Card style={{ gap: t.spacing.md }}>
          <AppText variant="label">Metin</AppText>
          <AppText variant="callout" selectable>
            {post.body || "Metin yok."}
          </AppText>
          {post.hashtags.length > 0 ? (
            <>
              <AppText variant="label">
                Hashtagler ({post.hashtags.length})
              </AppText>
              <AppText
                variant="caption"
                color="primary"
                selectable
                style={{ fontFamily: t.fonts.medium }}
              >
                {post.hashtags.join(" ")}
              </AppText>
            </>
          ) : null}
          <View
            style={{
              flexDirection: "row",
              gap: t.spacing.md,
              flexWrap: "wrap",
            }}
          >
            <Button
              title={copied === "text" ? "Kopyalandı" : "Metni kopyala"}
              variant="secondary"
              size="small"
              icon={copied === "text" ? "check" : undefined}
              onPress={() => copy("text")}
            />
            {post.hashtags.length > 0 ? (
              <Button
                title={copied === "tags" ? "Kopyalandı" : "Hashtagleri kopyala"}
                variant="secondary"
                size="small"
                icon={copied === "tags" ? "check" : undefined}
                onPress={() => copy("tags")}
              />
            ) : null}
          </View>
        </Card>

        {post.files.length > 0 && !post.isVideo ? (
          <Button
            title="Yeniden paylaş / planla"
            icon="share"
            onPress={() =>
              router.push({
                pathname: "/gecmis/paylas",
                params: { id: post.id },
              })
            }
          />
        ) : post.isVideo ? (
          <AppText variant="caption" color="textSecondary">
            Videolar yeniden paylaşılamaz; yalnızca kapak görseli alındı.
            Videoyu Instagram'dan kaydedip Galeri'den ekleyebilirsiniz.
          </AppText>
        ) : null}
        {post.files.length > 0 ? (
          <Button
            variant="secondary"
            title={
              post.files.length > 1
                ? "Görselleri Fotoğraflar'a kaydet"
                : "Görseli Fotoğraflar'a kaydet"
            }
            icon="download"
            onPress={save}
          />
        ) : null}
        {all.map((x) =>
          x.permalink ? (
            <Button
              key={x.id}
              title={x.platform === 'instagram' ? "Instagram'da aç" : "Facebook'ta aç"}
              variant="secondary"
              icon="external"
              onPress={() => Linking.openURL(x.permalink!)}
            />
          ) : null,
        )}
        <Button
          title="Uygulamadan kaldır"
          variant="ghost"
          icon="trash"
          onPress={remove}
        />
      </View>
    </Screen>
  );
}
