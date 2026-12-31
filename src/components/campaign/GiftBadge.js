import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform } from 'react-native';
import { View as MotiView } from 'moti';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import * as Haptics from 'expo-haptics';
import { fetchLiveCampaigns, onCampaignsChanged } from '../../services/campaignApi';

const LottieView = Platform.OS !== 'web' ? require('lottie-react-native').default : null;
const GIFT = require('../../../assets/lottie/Gift Reward Animation.json');

/**
 * Eye-catching "Win" pill in the top header, shown only while a campaign is live.
 * Lets people get back to the campaign after closing the popup.
 */
export default function GiftBadge() {
    const navigation = useNavigation();
    const [campaign, setCampaign] = useState(null);

    useEffect(() => {
        let alive = true;
        const pick = (list) => alive && setCampaign(list?.[0] || null);
        fetchLiveCampaigns().then(pick);
        const off = onCampaignsChanged(pick);
        return () => { alive = false; off(); };
    }, []);

    if (!campaign) return null;

    const open = () => {
        if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        navigation.navigate('Campaign', { campaignId: campaign.id });
    };

    return (
        <MotiView
            from={{ scale: 1 }}
            animate={{ scale: 1.05 }}
            transition={{ type: 'timing', duration: 900, loop: true }}
            style={styles.outer}
        >
            <TouchableOpacity onPress={open} activeOpacity={0.85} style={styles.pill}
                accessibilityRole="button" accessibilityLabel={`${campaign.badgeLabel || 'Win'}: ${campaign.title}`}>
                <View style={styles.giftBox}>
                    {LottieView ? (
                        <LottieView source={GIFT} autoPlay loop style={styles.lottie} resizeMode="cover" />
                    ) : (
                        <MotiView
                            from={{ rotate: '-10deg' }}
                            animate={{ rotate: '10deg' }}
                            transition={{ type: 'timing', duration: 500, loop: true }}
                        >
                            <Ionicons name="gift" size={20} color="#fff" />
                        </MotiView>
                    )}
                </View>
                <View style={styles.texts}>
                    <Text style={styles.win}>WIN 🎁</Text>
                    <Text style={styles.label} numberOfLines={1}>{campaign.badgeLabel || 'Lucky Draw'}</Text>
                </View>
                {/* shine sweep */}
                <MotiView
                    pointerEvents="none"
                    from={{ translateX: -40 }}
                    animate={{ translateX: 140 }}
                    transition={{ type: 'timing', duration: 1600, loop: true, repeatReverse: false, delay: 600 }}
                    style={styles.shineTrack}
                >
                    <View style={styles.shine} />
                </MotiView>
            </TouchableOpacity>
        </MotiView>
    );
}

const styles = StyleSheet.create({
    outer: { marginRight: 2 },
    pill: {
        flexDirection: 'row', alignItems: 'center', height: 38, paddingLeft: 3, paddingRight: 11,
        borderRadius: 19, backgroundColor: '#7C3AED', overflow: 'hidden',
        borderWidth: 1.5, borderColor: '#FCD34D',
        shadowColor: '#7C3AED', shadowOpacity: 0.45, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 5,
    },
    giftBox: { width: 32, height: 32, borderRadius: 16, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: '#8a02d2' },
    lottie: { width: 52, height: 32 },
    texts: { marginLeft: 6, maxWidth: 82 },
    win: { color: '#FDE68A', fontSize: 10, lineHeight: 12, fontFamily: 'Outfit_700Bold', letterSpacing: 0.8 },
    label: { color: '#fff', fontSize: 12, lineHeight: 15, fontFamily: 'Outfit_700Bold' },
    shineTrack: { position: 'absolute', top: -10, bottom: -10, left: 0, width: 18 },
    shine: { flex: 1, backgroundColor: 'rgba(255,255,255,0.28)', transform: [{ rotate: '20deg' }] },
});
