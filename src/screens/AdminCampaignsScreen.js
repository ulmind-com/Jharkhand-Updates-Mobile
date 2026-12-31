import React, { useCallback, useState } from 'react';
import { View, Text, Image, TouchableOpacity, FlatList, StyleSheet, ActivityIndicator, Alert, Platform, Switch, RefreshControl } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { ThemeContext } from '../context/ThemeContext';
import { adminApi, errorMessage, formatDay, invalidateCampaigns, DEFAULT_ACCENT } from '../services/campaignApi';

const STATE_STYLE = {
    LIVE: { bg: '#DCFCE7', fg: '#15803D', label: 'Live' },
    SCHEDULED: { bg: '#DBEAFE', fg: '#1D4ED8', label: 'Scheduled' },
    ENDED: { bg: '#F3F4F6', fg: '#4B5563', label: 'Ended' },
    DISABLED: { bg: '#FEF3C7', fg: '#B45309', label: 'Paused' },
};
const PLATFORM_LABEL = { APP: 'App only', WEB: 'Website only', BOTH: 'App + Website' };

const confirm = (title, msg, onYes) => {
    if (Platform.OS === 'web') { if (window.confirm(`${title}\n\n${msg}`)) onYes(); return; }
    Alert.alert(title, msg, [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: onYes }]);
};
const notify = (msg) => (Platform.OS === 'web' ? window.alert(msg) : Alert.alert('', msg));

export default function AdminCampaignsScreen({ navigation }) {
    const { isDarkMode, colors } = React.useContext(ThemeContext);
    const s = getStyles(colors, isDarkMode);
    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);

    const load = useCallback(async () => {
        try {
            setItems((await adminApi.list()) || []);
        } catch (e) {
            notify(errorMessage(e, 'Could not load campaigns'));
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, []);

    useFocusEffect(useCallback(() => { load(); }, [load]));

    const toggle = async (c, value) => {
        setItems((list) => list.map((x) => (x.id === c.id ? { ...x, enabled: value } : x)));
        try {
            const updated = await adminApi.setEnabled(c.id, value);
            setItems((list) => list.map((x) => (x.id === c.id ? updated : x)));
            invalidateCampaigns();
        } catch (e) {
            notify(errorMessage(e));
            load();
        }
    };

    const remove = (c) => confirm('Delete campaign?', `"${c.title}" and all ${c.totalEntries || 0} entries will be deleted permanently. This cannot be undone.`, async () => {
        try {
            await adminApi.remove(c.id);
            setItems((list) => list.filter((x) => x.id !== c.id));
            invalidateCampaigns();
        } catch (e) {
            notify(errorMessage(e));
        }
    });

    const renderItem = ({ item: c }) => {
        const st = STATE_STYLE[c.state] || STATE_STYLE.ENDED;
        const accent = c.accentColor || DEFAULT_ACCENT;
        return (
            <View style={s.card}>
                <TouchableOpacity style={s.row} activeOpacity={0.8} onPress={() => navigation.navigate('AdminCampaignEntries', { campaign: c })}>
                    {c.posterUrl ? <Image source={{ uri: c.posterUrl }} style={s.thumb} /> : (
                        <View style={[s.thumb, { backgroundColor: accent, alignItems: 'center', justifyContent: 'center' }]}>
                            <Ionicons name="gift" size={26} color="#FDE68A" />
                        </View>
                    )}
                    <View style={{ flex: 1 }}>
                        <View style={s.badges}>
                            <View style={[s.state, { backgroundColor: isDarkMode ? '#2a2a2a' : st.bg }]}><Text style={[s.stateText, { color: st.fg }]}>{st.label}</Text></View>
                            <Text style={s.platform}>{PLATFORM_LABEL[c.platform] || c.platform}</Text>
                        </View>
                        <Text style={s.title} numberOfLines={2}>{c.title}</Text>
                        <Text style={s.dates}>{formatDay(c.startAt)} → {formatDay(c.endAt)}</Text>
                    </View>
                </TouchableOpacity>
                <View style={s.stats}>
                    <Stat s={s} value={c.totalEntries ?? 0} label="Entries" />
                    <Stat s={s} value={c.todayEntries ?? 0} label="Today" />
                    <Stat s={s} value={c.winners ?? 0} label="Winners" />
                </View>
                <View style={s.actions}>
                    <View style={s.switchRow}>
                        <Switch value={!!c.enabled} onValueChange={(v) => toggle(c, v)} trackColor={{ true: '#86EFAC', false: '#D1D5DB' }} thumbColor={c.enabled ? '#16A34A' : '#f4f3f4'} />
                        <Text style={s.switchText}>{c.enabled ? 'On' : 'Off'}</Text>
                    </View>
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                        <IconBtn s={s} icon="people-outline" label="Entries" onPress={() => navigation.navigate('AdminCampaignEntries', { campaign: c })} />
                        <IconBtn s={s} icon="create-outline" label="Edit" onPress={() => navigation.navigate('AdminCampaignEdit', { campaignId: c.id })} />
                        <IconBtn s={s} icon="trash-outline" danger onPress={() => remove(c)} />
                    </View>
                </View>
            </View>
        );
    };

    return (
        <SafeAreaView style={s.container} edges={['top']}>
            <View style={s.header}>
                <TouchableOpacity onPress={() => navigation.goBack()} style={{ padding: 4 }}><Ionicons name="chevron-back" size={26} color={colors.primary} /></TouchableOpacity>
                <Text style={s.headerTitle}>Campaigns</Text>
                <TouchableOpacity onPress={() => navigation.navigate('AdminCampaignEdit', {})} style={s.newBtn}>
                    <Ionicons name="add" size={18} color="#fff" /><Text style={s.newText}>New</Text>
                </TouchableOpacity>
            </View>
            {loading ? <ActivityIndicator style={{ marginTop: 40 }} size="large" color={colors.primary} /> : (
                <FlatList
                    data={items}
                    keyExtractor={(c) => String(c.id)}
                    renderItem={renderItem}
                    contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
                    refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />}
                    ListEmptyComponent={
                        <View style={s.empty}>
                            <Ionicons name="megaphone-outline" size={48} color={colors.textDim} />
                            <Text style={s.emptyTitle}>No campaigns yet</Text>
                            <Text style={s.emptyText}>Create a lucky draw, contest or survey. You choose the poster, dates, form fields and where it shows.</Text>
                            <TouchableOpacity onPress={() => navigation.navigate('AdminCampaignEdit', {})} style={[s.newBtn, { marginTop: 16, paddingHorizontal: 18, paddingVertical: 10 }]}>
                                <Ionicons name="add" size={18} color="#fff" /><Text style={s.newText}>Create campaign</Text>
                            </TouchableOpacity>
                        </View>
                    }
                />
            )}
        </SafeAreaView>
    );
}

const Stat = ({ s, value, label }) => (
    <View style={s.stat}><Text style={s.statValue}>{value}</Text><Text style={s.statLabel}>{label}</Text></View>
);
const IconBtn = ({ s, icon, label, onPress, danger }) => (
    <TouchableOpacity onPress={onPress} style={[s.iconBtn, danger && { borderColor: '#FECACA' }]}>
        <Ionicons name={icon} size={17} color={danger ? '#DC2626' : s.iconColor.color} />
        {!!label && <Text style={s.iconBtnText}>{label}</Text>}
    </TouchableOpacity>
);

const getStyles = (colors, isDarkMode) => StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, paddingVertical: 12, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
    headerTitle: { fontSize: 20, fontFamily: 'Outfit_700Bold', color: colors.text },
    newBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.primary, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999 },
    newText: { color: '#fff', fontSize: 14, fontFamily: 'Outfit_600SemiBold' },
    card: { backgroundColor: colors.surface, borderRadius: 18, padding: 14, marginBottom: 14, borderWidth: 1, borderColor: isDarkMode ? '#2a2a2a' : '#EEF0F3' },
    row: { flexDirection: 'row', gap: 12 },
    thumb: { width: 64, height: 80, borderRadius: 12, backgroundColor: colors.surfaceDeeper },
    badges: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
    state: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
    stateText: { fontSize: 11, fontFamily: 'Outfit_700Bold' },
    platform: { fontSize: 11, fontFamily: 'Outfit_500Medium', color: colors.textDim },
    title: { fontSize: 16, lineHeight: 21, fontFamily: 'Outfit_700Bold', color: colors.text },
    dates: { marginTop: 4, fontSize: 12, fontFamily: 'Outfit_400Regular', color: colors.textDim },
    stats: { flexDirection: 'row', marginTop: 12, backgroundColor: colors.surfaceDeeper, borderRadius: 12, paddingVertical: 8 },
    stat: { flex: 1, alignItems: 'center' },
    statValue: { fontSize: 18, fontFamily: 'Outfit_700Bold', color: colors.text },
    statLabel: { fontSize: 11, fontFamily: 'Outfit_500Medium', color: colors.textDim },
    actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12 },
    switchRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    switchText: { fontSize: 13, fontFamily: 'Outfit_600SemiBold', color: colors.text },
    iconBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderColor: isDarkMode ? '#333' : '#E5E7EB', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 7 },
    iconBtnText: { fontSize: 12, fontFamily: 'Outfit_600SemiBold', color: colors.text },
    iconColor: { color: colors.text },
    empty: { alignItems: 'center', paddingTop: 60, paddingHorizontal: 24 },
    emptyTitle: { marginTop: 12, fontSize: 18, fontFamily: 'Outfit_700Bold', color: colors.text },
    emptyText: { marginTop: 6, fontSize: 14, lineHeight: 20, textAlign: 'center', fontFamily: 'Outfit_400Regular', color: colors.textDim },
});
