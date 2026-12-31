import React, { useEffect, useState } from 'react';
import { Modal, View, Text, Image, TouchableOpacity, StyleSheet, useWindowDimensions, Platform } from 'react-native';
import { View as MotiView } from 'moti';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import * as Haptics from 'expo-haptics';
import { fetchLiveCampaigns, shouldShowPopup, markPopupShown, DEFAULT_ACCENT } from '../../services/campaignApi';

/** Poster popup for the first live campaign: tapping the poster opens it. Once a day per device, never after the user has entered. */
export default function CampaignPopup({ delay = 1200 }) {
    const navigation = useNavigation();
    const { width, height } = useWindowDimensions();
    const [campaign, setCampaign] = useState(null);
    const [visible, setVisible] = useState(false);

    useEffect(() => {
        let alive = true;
        const t = setTimeout(async () => {
            const list = await fetchLiveCampaigns();
            for (const c of list) {
                if (await shouldShowPopup(c)) {
                    if (!alive) return;
                    setCampaign(c);
                    setVisible(true);
                    markPopupShown(c.id);
                    return;
                }
            }
        }, delay);
        return () => { alive = false; clearTimeout(t); };
    }, [delay]);

    if (!campaign) return null;
    const accent = campaign.accentColor || DEFAULT_ACCENT;
    const cardW = Math.min(width - 48, 380, (height - 160) * 0.8);

    const close = () => setVisible(false);
    const open = () => {
        if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        setVisible(false);
        navigation.navigate('Campaign', { campaignId: campaign.id });
    };

    return (
        <Modal visible={visible} transparent animationType="fade" onRequestClose={close} statusBarTranslucent>
            <View style={styles.backdrop}>
                <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={close} />
                <MotiView
                    from={{ opacity: 0, scale: 0.85, translateY: 30 }}
                    animate={{ opacity: 1, scale: 1, translateY: 0 }}
                    transition={{ type: 'spring', damping: 16, stiffness: 160 }}
                    style={{ width: cardW }}
                >
                    <TouchableOpacity activeOpacity={0.88} onPress={open} accessibilityRole="button" accessibilityLabel={`Open ${campaign.title}`}>
                        {campaign.posterUrl ? (
                            <Image source={{ uri: campaign.posterUrl }} style={[styles.poster, { width: cardW, height: cardW * 1.25 }]} resizeMode="cover" />
                        ) : (
                            <View style={[styles.fallback, { width: cardW, height: cardW * 1.1, backgroundColor: accent }]}>
                                <Ionicons name="gift" size={64} color="#FDE68A" />
                                <Text style={styles.fbTitle}>{campaign.title}</Text>
                                {!!campaign.tagline && <Text style={styles.fbTag}>{campaign.tagline}</Text>}
                            </View>
                        )}
                    </TouchableOpacity>
                    <TouchableOpacity onPress={close} style={styles.close} hitSlop={12} accessibilityLabel="Close">
                        <Ionicons name="close" size={20} color="#111827" />
                    </TouchableOpacity>
                </MotiView>
            </View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: 'rgba(3,7,18,0.72)', alignItems: 'center', justifyContent: 'center' },
    poster: { borderRadius: 22, backgroundColor: '#0B5D44' },
    fallback: { borderRadius: 22, alignItems: 'center', justifyContent: 'center', padding: 24 },
    fbTitle: { color: '#fff', fontSize: 26, fontFamily: 'Outfit_700Bold', textAlign: 'center', marginTop: 14 },
    fbTag: { color: 'rgba(255,255,255,0.85)', fontSize: 15, fontFamily: 'Outfit_500Medium', textAlign: 'center', marginTop: 8 },
    close: { position: 'absolute', top: -14, right: -14, width: 34, height: 34, borderRadius: 17, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', elevation: 6, shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } },
});
