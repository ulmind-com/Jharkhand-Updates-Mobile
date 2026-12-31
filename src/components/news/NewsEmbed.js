import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Image, TouchableOpacity, StyleSheet, Linking, Platform, ActivityIndicator, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { WebView } from 'react-native-webview';
import { youtubeId, instagramId, isFacebookVideo } from './newsContent';

const BASE_URL = 'https://jharkhandupdates.com';
const MAX_EMBED_H = 1100;

// Reports the page height to React Native so social embeds size to their content.
const HEIGHT_JS = `
(function(){
  function send(){ var h=Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0);
    if(window.ReactNativeWebView){ window.ReactNativeWebView.postMessage(String(h)); }
    else if(window.parent && window.parent!==window){ window.parent.postMessage({jhEmbedId: window.name, h: h}, '*'); } }
  window.addEventListener('load', send); setInterval(send, 700); send();
})(); true;`;

const page = (body, extraHead = '', autoHeight = false) => `<!DOCTYPE html><html><head>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">${extraHead}
<style>html,body{margin:0;padding:0;background:transparent;overflow:hidden}
iframe{border:0;display:block;width:100%}.twitter-tweet{margin:0 auto!important}</style>
</head><body>${body}${autoHeight ? `<script>${HEIGHT_JS}</script>` : ''}</body></html>`;

/** WebView (native) / iframe (web) that grows to fit its content. */
function AutoHeightFrame({ html, uri, initialHeight = 420, fixedHeight, style }) {
    const [height, setHeight] = useState(fixedHeight || initialHeight);
    const [loading, setLoading] = useState(true);
    const loadedRef = useRef(false);
    const frameName = useRef(`jh_embed_${Math.random().toString(36).slice(2)}`).current;

    useEffect(() => {
        if (Platform.OS !== 'web' || fixedHeight || typeof window === 'undefined') return undefined;
        const onMsg = (e) => {
            const d = e.data;
            if (d && d.jhEmbedId === frameName && d.h > 50) setHeight(Math.min(d.h + 16, MAX_EMBED_H));
        };
        window.addEventListener('message', onMsg);
        return () => window.removeEventListener('message', onMsg);
    }, [fixedHeight, frameName]);

    if (Platform.OS === 'web') {
        return React.createElement('iframe', {
            name: frameName,
            srcDoc: html, src: html ? undefined : uri,
            style: { width: '100%', height, border: 0, borderRadius: 14, display: 'block' },
            allow: 'autoplay; encrypted-media; picture-in-picture; fullscreen', allowFullScreen: true,
            sandbox: 'allow-scripts allow-same-origin allow-popups allow-presentation',
        });
    }

    return (
        <View style={[{ height, overflow: 'hidden', borderRadius: 14 }, style]}>
            <WebView
                source={html ? { html, baseUrl: BASE_URL } : { uri }}
                originWhitelist={['*']}
                javaScriptEnabled
                domStorageEnabled
                allowsFullscreenVideo
                allowsInlineMediaPlayback
                mediaPlaybackRequiresUserAction={false}
                scrollEnabled={false}
                setSupportMultipleWindows={false}
                injectedJavaScript={fixedHeight ? undefined : HEIGHT_JS}
                onMessage={(e) => {
                    if (fixedHeight) return;
                    const h = parseInt(e.nativeEvent.data, 10);
                    if (h > 50) setHeight(Math.min(h + 16, MAX_EMBED_H));
                }}
                onLoadEnd={() => { loadedRef.current = true; setLoading(false); }}
                onShouldStartLoadWithRequest={(req) => {
                    // After the embed has loaded, taps on links open in the browser/app instead of inside the card
                    if (loadedRef.current && req.isTopFrame !== false && /^https?:/.test(req.url) && req.url !== uri) {
                        Linking.openURL(req.url).catch(() => {});
                        return false;
                    }
                    return true;
                }}
                style={{ backgroundColor: 'transparent' }}
            />
            {loading && (
                <View style={styles.loader} pointerEvents="none">
                    <ActivityIndicator color="#10b981" />
                </View>
            )}
        </View>
    );
}

/** Rich preview card for a normal link: featured image (with play badge for videos), title, description. */
export function LinkCard({ url, preview = {}, colors, isDarkMode, fontFamily }) {
    const hasVideo = !!preview.video || !!preview.videoId;
    const open = () => Linking.openURL(url).catch(() => {});
    let host = '';
    try { host = new URL(url).hostname.replace(/^www\./, ''); } catch { /* ignore */ }

    return (
        <TouchableOpacity activeOpacity={0.85} onPress={open}
            style={[styles.card, { backgroundColor: isDarkMode ? '#1f2937' : '#fff', borderColor: isDarkMode ? '#374151' : '#e5e7eb' }]}>
            {preview.image ? (
                <View>
                    <Image source={{ uri: preview.image }} style={styles.cardImage} resizeMode="cover" />
                    {hasVideo && (
                        <View style={styles.playBadge}>
                            <Ionicons name="play" size={26} color="#fff" style={{ marginLeft: 3 }} />
                        </View>
                    )}
                </View>
            ) : null}
            <View style={styles.cardBody}>
                <Text style={[styles.cardSite, { color: colors.textDim }]} numberOfLines={1}>
                    {(preview.siteName || host || 'Link').toUpperCase()}
                </Text>
                {preview.title ? (
                    <Text style={[styles.cardTitle, { color: colors.text, fontFamily }]} numberOfLines={3}>{preview.title}</Text>
                ) : null}
                {preview.description ? (
                    <Text style={[styles.cardDesc, { color: colors.textDim }]} numberOfLines={3}>{preview.description}</Text>
                ) : null}
                <View style={styles.cardFooter}>
                    <Ionicons name="open-outline" size={14} color={colors.primary} />
                    <Text style={[styles.cardLink, { color: colors.primary }]} numberOfLines={1}>{host || url}</Text>
                </View>
            </View>
        </TouchableOpacity>
    );
}

export default function NewsEmbed({ block, colors, isDarkMode, fontFamily }) {
    const { width } = useWindowDimensions();
    const frameW = Math.min(width - 32, 680);
    const { url, provider, preview = {} } = block;

    const content = useMemo(() => {
        if (provider === 'youtube') {
            const id = preview.videoId || youtubeId(url);
            if (!id) return null;
            const h = Math.round((frameW * 9) / 16);
            const src = `https://www.youtube-nocookie.com/embed/${id}?playsinline=1&rel=0&modestbranding=1`;
            return { html: page(`<iframe src="${src}" style="height:${h}px" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>`), fixedHeight: h };
        }
        if (provider === 'twitter') {
            const safe = url.replace(/"/g, '&quot;');
            return {
                html: page(`<blockquote class="twitter-tweet" data-dnt="true" data-theme="${isDarkMode ? 'dark' : 'light'}"><a href="${safe}"></a></blockquote>`,
                    '<script async src="https://platform.twitter.com/widgets.js" charset="utf-8"></script>', true),
                initialHeight: 520,
            };
        }
        if (provider === 'facebook') {
            const kind = isFacebookVideo(url) ? 'video' : 'post';
            const fb = `https://www.facebook.com/plugins/${kind}.php?href=${encodeURIComponent(url)}&show_text=true&width=${Math.round(frameW)}`;
            return { uri: fb, initialHeight: kind === 'video' ? Math.round((frameW * 9) / 16) + 160 : 560 };
        }
        if (provider === 'instagram') {
            const id = instagramId(url);
            if (!id) return null;
            return { uri: `https://www.instagram.com/p/${id}/embed/captioned/`, initialHeight: 640 };
        }
        return null;
    }, [provider, url, preview.videoId, frameW, isDarkMode]);

    if (!content) {
        return <LinkCard url={url} preview={preview} colors={colors} isDarkMode={isDarkMode} fontFamily={fontFamily} />;
    }

    return (
        <View>
            <AutoHeightFrame {...content} />
            <TouchableOpacity onPress={() => Linking.openURL(url).catch(() => {})} style={styles.sourceRow} activeOpacity={0.7}>
                <Ionicons name={{ youtube: 'logo-youtube', twitter: 'logo-twitter', facebook: 'logo-facebook', instagram: 'logo-instagram' }[provider]} size={14} color={colors.textDim} />
                <Text style={[styles.sourceText, { color: colors.textDim }]} numberOfLines={1}>
                    {(provider === 'youtube' && preview.title) || { youtube: 'Watch on YouTube', twitter: 'View on X', facebook: 'View on Facebook', instagram: 'View on Instagram' }[provider]}
                </Text>
                <Ionicons name="open-outline" size={13} color={colors.textDim} />
            </TouchableOpacity>
        </View>
    );
}

const styles = StyleSheet.create({
    loader: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
    card: { borderWidth: 1, borderRadius: 16, overflow: 'hidden' },
    cardImage: { width: '100%', aspectRatio: 1.91, backgroundColor: '#e5e7eb' },
    playBadge: {
        position: 'absolute', top: '50%', left: '50%', width: 56, height: 56, borderRadius: 28, marginTop: -28, marginLeft: -28,
        backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center',
    },
    cardBody: { padding: 14 },
    cardSite: { fontSize: 11, fontFamily: 'Outfit_600SemiBold', letterSpacing: 0.6, marginBottom: 4 },
    cardTitle: { fontSize: 16, lineHeight: 23, fontWeight: '700' },
    cardDesc: { fontSize: 13, lineHeight: 19, marginTop: 4, fontFamily: 'Outfit_400Regular' },
    cardFooter: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 10 },
    cardLink: { fontSize: 12, fontFamily: 'Outfit_600SemiBold', flexShrink: 1 },
    sourceRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingTop: 8, paddingHorizontal: 2 },
    sourceText: { flex: 1, fontSize: 12, fontFamily: 'Outfit_500Medium' },
});
