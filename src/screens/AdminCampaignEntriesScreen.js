import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
    View, Text, TextInput, TouchableOpacity, FlatList, StyleSheet, ActivityIndicator, Alert, Platform, Linking, Modal, ScrollView, RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { View as MotiView } from 'moti';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { ThemeContext } from '../context/ThemeContext';
import { adminApi, errorMessage, formatDateTime, formatDay, toServerDate, fromServerDate } from '../services/campaignApi';

const RANGES = [
    { id: 'week', label: 'This week' },
    { id: 'last7', label: 'Last 7 days' },
    { id: 'today', label: 'Today' },
    { id: 'all', label: 'All time' },
];
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
function rangeFor(id, campaign) {
    const now = new Date();
    const end = new Date(now.getTime() + 60000);
    if (id === 'today') return { from: startOfDay(now), to: end };
    if (id === 'last7') return { from: new Date(now.getTime() - 7 * 86400000), to: end };
    if (id === 'week') {
        const monday = startOfDay(now);
        monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
        return { from: monday, to: end };
    }
    const start = fromServerDate(campaign?.startAt) || new Date(2020, 0, 1);
    return { from: new Date(start.getTime() - 86400000), to: end };
}
const notify = (msg) => (Platform.OS === 'web' ? window.alert(msg) : Alert.alert('', msg));

export default function AdminCampaignEntriesScreen({ route, navigation }) {
    const campaign = route.params?.campaign;
    const { isDarkMode, colors } = React.useContext(ThemeContext);
    const s = useMemo(() => getStyles(colors, isDarkMode), [colors, isDarkMode]);
    const [range, setRange] = useState('week');
    const [winnersOnly, setWinnersOnly] = useState(false);
    const [rows, setRows] = useState([]);
    const [total, setTotal] = useState(0);
    const [page, setPage] = useState(0);
    const [last, setLast] = useState(true);
    const [loading, setLoading] = useState(true);
    const [more, setMore] = useState(false);
    const [refreshing, setRefreshing] = useState(false);
    const [drawOpen, setDrawOpen] = useState(false);
    const [drawCount, setDrawCount] = useState(3);
    const [drawing, setDrawing] = useState(false);
    const [result, setResult] = useState(null);
    const [expanded, setExpanded] = useState(null);
    const [exporting, setExporting] = useState(false);
    const [query, setQuery] = useState('');
    const [q, setQ] = useState('');
    useEffect(() => { const t = setTimeout(() => setQ(query.trim()), 400); return () => clearTimeout(t); }, [query]);

    const fieldLabels = useMemo(() => {
        const m = {};
        (campaign?.formFields || []).forEach((f) => { m[f.key] = f.label; });
        return m;
    }, [campaign]);

    const params = useCallback((p) => {
        const { from, to } = rangeFor(range, campaign);
        return { from: toServerDate(from), to: toServerDate(to), winnersOnly, q: q || undefined, page: p, size: 30 };
    }, [range, winnersOnly, campaign, q]);

    const load = useCallback(async (p = 0) => {
        try {
            const data = await adminApi.entries(campaign.id, params(p));
            setRows((old) => (p === 0 ? data.content : [...old, ...data.content]));
            setTotal(data.totalElements);
            setPage(p);
            setLast(data.last);
        } catch (e) {
            notify(errorMessage(e, 'Could not load entries'));
        } finally {
            setLoading(false);
            setMore(false);
            setRefreshing(false);
        }
    }, [campaign, params]);

    useEffect(() => { setLoading(true); load(0); }, [range, winnersOnly, q]);

    const runDraw = async () => {
        const { from, to } = rangeFor(range, campaign);
        setDrawing(true);
        try {
            const r = await adminApi.draw(campaign.id, { from: toServerDate(from), to: toServerDate(to), winners: drawCount, excludePreviousWinners: true });
            setResult(r);
            load(0);
        } catch (e) {
            notify(errorMessage(e, 'Draw failed'));
        } finally {
            setDrawing(false);
        }
    };

    const exportCsv = async () => {
        setExporting(true);
        try {
            const { from, to } = rangeFor(range, campaign);
            const csv = await adminApi.exportCsv(campaign.id, { from: toServerDate(from), to: toServerDate(to), winnersOnly });
            const name = `${campaign.slug || 'campaign'}-${range}${winnersOnly ? '-winners' : ''}.csv`;
            if (Platform.OS === 'web') {
                const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
                const a = document.createElement('a');
                a.href = url; a.download = name; a.click();
                setTimeout(() => URL.revokeObjectURL(url), 2000);
            } else {
                const path = FileSystem.cacheDirectory + name;
                await FileSystem.writeAsStringAsync(path, csv, { encoding: FileSystem.EncodingType.UTF8 });
                await Sharing.shareAsync(path, { mimeType: 'text/csv', dialogTitle: 'Export entries', UTI: 'public.comma-separated-values-text' });
            }
        } catch (e) {
            notify(errorMessage(e, 'Export failed'));
        } finally {
            setExporting(false);
        }
    };

    const removeEntry = (e) => {
        const go = async () => {
            try {
                await adminApi.deleteEntry(campaign.id, e.id);
                setRows((r) => r.filter((x) => x.id !== e.id));
                setTotal((t) => t - 1);
            } catch (err) { notify(errorMessage(err)); }
        };
        if (Platform.OS === 'web') { if (window.confirm(`Delete the entry from ${e.name}?`)) go(); return; }
        Alert.alert('Delete entry?', `Entry from ${e.name} will be removed.`, [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: go }]);
    };

    const renderItem = ({ item: e }) => {
        const extra = Object.entries(e.answers || {}).filter(([k]) => !['name', 'full_name', 'mobile', 'email'].includes(k) && fieldLabels[k] && typeof e.answers[k] !== 'boolean');
        const open = expanded === e.id;
        return (
            <TouchableOpacity activeOpacity={0.85} onPress={() => setExpanded(open ? null : e.id)} style={[s.row, e.winner && s.winnerRow]}>
                <View style={[s.avatar, e.winner && { backgroundColor: '#F59E0B' }]}>
                    {e.winner ? <Ionicons name="trophy" size={16} color="#fff" /> : <Text style={s.avatarText}>{(e.name || '?').trim().charAt(0).toUpperCase()}</Text>}
                </View>
                <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Text style={s.name} numberOfLines={1}>{e.name}</Text>
                        {e.winner && <View style={s.winTag}><Text style={s.winTagText}>WINNER</Text></View>}
                    </View>
                    <Text style={s.sub}>+91 {e.mobile}{e.email ? `  ·  ${e.email}` : ''}</Text>
                    <Text style={s.time}><Text style={s.code}>{e.entryCode || `#${e.id}`}</Text> · {formatDateTime(e.createdAt)}{e.platform ? ` · ${e.platform}` : ''}</Text>
                    {open && (
                        <View style={s.answers}>
                            {extra.length ? extra.map(([k, v]) => (
                                <View key={k} style={{ marginBottom: 8 }}>
                                    <Text style={s.qLabel}>{fieldLabels[k]}</Text>
                                    <Text style={s.qValue}>{String(v)}</Text>
                                </View>
                            )) : <Text style={s.qLabel}>No other answers</Text>}
                            <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
                                <Chip s={s} icon="call" label="Call" onPress={() => Linking.openURL(`tel:+91${e.mobile}`)} />
                                <Chip s={s} icon="logo-whatsapp" label="WhatsApp" onPress={() => Linking.openURL(`https://wa.me/91${e.mobile}`)} />
                                <Chip s={s} icon="trash-outline" label="Delete" danger onPress={() => removeEntry(e)} />
                            </View>
                        </View>
                    )}
                </View>
            </TouchableOpacity>
        );
    };

    return (
        <SafeAreaView style={s.container} edges={['top']}>
            <View style={s.header}>
                <TouchableOpacity onPress={() => navigation.goBack()} style={{ padding: 4 }}><Ionicons name="chevron-back" size={26} color={colors.primary} /></TouchableOpacity>
                <View style={{ flex: 1, marginHorizontal: 8 }}>
                    <Text style={s.headerTitle} numberOfLines={1}>{campaign?.title}</Text>
                    <Text style={s.headerSub}>{formatDay(campaign?.startAt)} – {formatDay(campaign?.endAt)}</Text>
                </View>
                <TouchableOpacity onPress={exportCsv} disabled={exporting} style={s.headerBtn}>
                    {exporting ? <ActivityIndicator size="small" color={colors.primary} /> : <Ionicons name="download-outline" size={22} color={colors.primary} />}
                </TouchableOpacity>
            </View>

            <View style={s.filters}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingHorizontal: 16 }}>
                    {RANGES.map((r) => (
                        <TouchableOpacity key={r.id} onPress={() => setRange(r.id)} style={[s.filter, range === r.id && s.filterOn]}>
                            <Text style={[s.filterText, range === r.id && s.filterTextOn]}>{r.label}</Text>
                        </TouchableOpacity>
                    ))}
                    <TouchableOpacity onPress={() => setWinnersOnly(!winnersOnly)} style={[s.filter, winnersOnly && { backgroundColor: '#F59E0B', borderColor: '#F59E0B' }]}>
                        <Ionicons name="trophy-outline" size={13} color={winnersOnly ? '#fff' : colors.text} />
                        <Text style={[s.filterText, winnersOnly && s.filterTextOn]}>Winners</Text>
                    </TouchableOpacity>
                </ScrollView>
            </View>

            <View style={s.searchWrap}>
                <Ionicons name="search" size={16} color={colors.textDim} />
                <TextInput style={s.search} value={query} onChangeText={setQuery} placeholder="Search name, mobile, email or JU- number"
                    placeholderTextColor={colors.textDim} autoCapitalize="none" autoCorrect={false} />
                {!!query && <TouchableOpacity onPress={() => setQuery('')}><Ionicons name="close-circle" size={18} color={colors.textDim} /></TouchableOpacity>}
            </View>

            <View style={s.summary}>
                <Text style={s.summaryText}><Text style={s.summaryNum}>{total}</Text> {winnersOnly ? 'winners' : 'entries'}</Text>
                <TouchableOpacity style={s.drawBtn} onPress={() => { setResult(null); setDrawOpen(true); }}>
                    <Ionicons name="shuffle" size={16} color="#fff" />
                    <Text style={s.drawBtnText}>Pick winners</Text>
                </TouchableOpacity>
            </View>

            {loading ? <ActivityIndicator style={{ marginTop: 40 }} size="large" color={colors.primary} /> : (
                <FlatList
                    data={rows}
                    keyExtractor={(e) => String(e.id)}
                    renderItem={renderItem}
                    contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40 }}
                    onEndReachedThreshold={0.4}
                    onEndReached={() => { if (!last && !more) { setMore(true); load(page + 1); } }}
                    ListFooterComponent={more ? <ActivityIndicator style={{ margin: 16 }} color={colors.primary} /> : null}
                    refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(0); }} />}
                    ListEmptyComponent={
                        <View style={{ alignItems: 'center', paddingTop: 50 }}>
                            <Ionicons name="file-tray-outline" size={44} color={colors.textDim} />
                            <Text style={s.emptyText}>No {winnersOnly ? 'winners' : 'entries'} in this period</Text>
                        </View>
                    }
                />
            )}

            <Modal visible={drawOpen} transparent animationType="slide" onRequestClose={() => setDrawOpen(false)}>
                <View style={s.sheetBackdrop}>
                    <TouchableOpacity style={{ flex: 1 }} onPress={() => !drawing && setDrawOpen(false)} />
                    <View style={s.sheet}>
                        <View style={s.grabber} />
                        {!result ? (
                            <>
                                <Text style={s.sheetTitle}>Lucky draw</Text>
                                <Text style={s.sheetSub}>
                                    Picks winners at random from <Text style={{ fontFamily: 'Outfit_700Bold' }}>{RANGES.find((r) => r.id === range)?.label.toLowerCase()}</Text>'s entries.
                                    Each mobile number gets one chance and earlier winners are left out.
                                </Text>
                                <Text style={s.label}>Number of winners</Text>
                                <View style={{ flexDirection: 'row', gap: 8, marginBottom: 18 }}>
                                    {[1, 3, 5, 10].map((n) => (
                                        <TouchableOpacity key={n} onPress={() => setDrawCount(n)} style={[s.countBtn, drawCount === n && s.countOn]}>
                                            <Text style={[s.countText, drawCount === n && { color: '#fff' }]}>{n}</Text>
                                        </TouchableOpacity>
                                    ))}
                                </View>
                                <TouchableOpacity style={[s.runBtn, drawing && { opacity: 0.7 }]} onPress={runDraw} disabled={drawing}>
                                    {drawing ? <ActivityIndicator color="#fff" /> : (<><Ionicons name="sparkles" size={18} color="#fff" /><Text style={s.runText}>Draw {drawCount} winner{drawCount > 1 ? 's' : ''}</Text></>)}
                                </TouchableOpacity>
                            </>
                        ) : (
                            <>
                                <MotiView from={{ scale: 0.5, rotate: '-20deg' }} animate={{ scale: 1, rotate: '0deg' }} transition={{ type: 'spring', damping: 8 }} style={s.trophy}>
                                    <Ionicons name="trophy" size={34} color="#fff" />
                                </MotiView>
                                <Text style={[s.sheetTitle, { textAlign: 'center' }]}>{result.winners.length} winner{result.winners.length > 1 ? 's' : ''} picked</Text>
                                <Text style={[s.sheetSub, { textAlign: 'center' }]}>from {result.draw?.eligibleEntries ?? 0} eligible entries</Text>
                                <ScrollView style={{ maxHeight: 320 }}>
                                    {result.winners.map((w, i) => (
                                        <MotiView key={w.id} from={{ opacity: 0, translateY: 10 }} animate={{ opacity: 1, translateY: 0 }} transition={{ delay: 150 + i * 120 }} style={s.winnerItem}>
                                            <Text style={s.winnerNo}>{i + 1}</Text>
                                            <View style={{ flex: 1 }}>
                                                <Text style={s.name}>{w.name}</Text>
                                                <Text style={s.sub}>+91 {w.mobile}{w.email ? ` · ${w.email}` : ''}</Text>
                                                <Text style={[s.time, s.code]}>{w.entryCode}</Text>
                                            </View>
                                            <TouchableOpacity onPress={() => Linking.openURL(`tel:+91${w.mobile}`)} style={s.callBtn}><Ionicons name="call" size={16} color={colors.primary} /></TouchableOpacity>
                                        </MotiView>
                                    ))}
                                </ScrollView>
                                <TouchableOpacity style={[s.runBtn, { marginTop: 12 }]} onPress={() => setDrawOpen(false)}>
                                    <Text style={s.runText}>Done</Text>
                                </TouchableOpacity>
                            </>
                        )}
                    </View>
                </View>
            </Modal>
        </SafeAreaView>
    );
}

const Chip = ({ s, icon, label, onPress, danger }) => (
    <TouchableOpacity onPress={onPress} style={[s.chip, danger && { borderColor: '#FECACA' }]}>
        <Ionicons name={icon} size={13} color={danger ? '#DC2626' : s.chipIcon.color} />
        <Text style={[s.chipText, danger && { color: '#DC2626' }]}>{label}</Text>
    </TouchableOpacity>
);

const getStyles = (colors, isDarkMode) => StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 10, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
    headerTitle: { fontSize: 17, fontFamily: 'Outfit_700Bold', color: colors.text },
    headerSub: { fontSize: 12, fontFamily: 'Outfit_400Regular', color: colors.textDim },
    headerBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
    filters: { paddingVertical: 10, backgroundColor: colors.surface },
    filter: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderColor: isDarkMode ? '#333' : '#E5E7EB', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
    filterOn: { backgroundColor: colors.primary, borderColor: colors.primary },
    filterText: { fontSize: 13, fontFamily: 'Outfit_600SemiBold', color: colors.text },
    filterTextOn: { color: '#fff' },
    searchWrap: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 16, marginTop: 10, paddingHorizontal: 12, height: 42, borderRadius: 12, backgroundColor: colors.surface, borderWidth: 1, borderColor: isDarkMode ? '#333' : '#E5E7EB' },
    search: { flex: 1, fontSize: 14, fontFamily: 'Outfit_400Regular', color: colors.text, height: 40 },
    summary: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12 },
    summaryText: { fontSize: 14, fontFamily: 'Outfit_500Medium', color: colors.textDim },
    summaryNum: { fontSize: 20, fontFamily: 'Outfit_700Bold', color: colors.text },
    drawBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#D97706', paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999 },
    drawBtnText: { color: '#fff', fontSize: 14, fontFamily: 'Outfit_700Bold' },
    row: { flexDirection: 'row', gap: 12, backgroundColor: colors.surface, borderRadius: 14, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: isDarkMode ? '#2a2a2a' : '#EEF0F3' },
    winnerRow: { borderColor: '#FCD34D', backgroundColor: isDarkMode ? '#2a2210' : '#FFFBEB' },
    avatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
    avatarText: { color: '#fff', fontSize: 15, fontFamily: 'Outfit_700Bold' },
    name: { fontSize: 15, fontFamily: 'Outfit_700Bold', color: colors.text, flexShrink: 1 },
    winTag: { backgroundColor: '#F59E0B', paddingHorizontal: 6, paddingVertical: 1, borderRadius: 4 },
    winTagText: { color: '#fff', fontSize: 9, fontFamily: 'Outfit_700Bold', letterSpacing: 0.5 },
    sub: { fontSize: 13, fontFamily: 'Outfit_500Medium', color: colors.text, marginTop: 1 },
    code: { fontFamily: 'Outfit_700Bold', color: colors.primary },
    time: { fontSize: 11, fontFamily: 'Outfit_400Regular', color: colors.textDim, marginTop: 2 },
    answers: { marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: isDarkMode ? '#333' : '#F1F5F9' },
    qLabel: { fontSize: 12, fontFamily: 'Outfit_600SemiBold', color: colors.textDim },
    qValue: { fontSize: 14, lineHeight: 20, fontFamily: 'Outfit_400Regular', color: colors.text, marginTop: 2 },
    chip: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderColor: isDarkMode ? '#333' : '#E5E7EB', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
    chipIcon: { color: colors.primary },
    chipText: { fontSize: 12, fontFamily: 'Outfit_600SemiBold', color: colors.text },
    emptyText: { marginTop: 10, fontSize: 14, fontFamily: 'Outfit_500Medium', color: colors.textDim },
    sheetBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' },
    sheet: { backgroundColor: colors.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingBottom: 34 },
    grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: isDarkMode ? '#444' : '#D1D5DB', marginBottom: 14 },
    sheetTitle: { fontSize: 20, fontFamily: 'Outfit_700Bold', color: colors.text },
    sheetSub: { fontSize: 13, lineHeight: 19, fontFamily: 'Outfit_400Regular', color: colors.textDim, marginTop: 4, marginBottom: 16 },
    label: { fontSize: 13, fontFamily: 'Outfit_600SemiBold', color: colors.text, marginBottom: 8 },
    countBtn: { flex: 1, height: 46, borderRadius: 12, borderWidth: 1.5, borderColor: isDarkMode ? '#333' : '#E5E7EB', alignItems: 'center', justifyContent: 'center' },
    countOn: { backgroundColor: '#D97706', borderColor: '#D97706' },
    countText: { fontSize: 17, fontFamily: 'Outfit_700Bold', color: colors.text },
    runBtn: { height: 52, borderRadius: 26, backgroundColor: '#D97706', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
    runText: { color: '#fff', fontSize: 16, fontFamily: 'Outfit_700Bold' },
    trophy: { alignSelf: 'center', width: 70, height: 70, borderRadius: 35, backgroundColor: '#F59E0B', alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
    winnerItem: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: isDarkMode ? '#2a2a2a' : '#F1F5F9' },
    winnerNo: { width: 26, height: 26, borderRadius: 13, backgroundColor: '#FEF3C7', textAlign: 'center', lineHeight: 26, fontSize: 13, fontFamily: 'Outfit_700Bold', color: '#B45309', overflow: 'hidden' },
    callBtn: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: isDarkMode ? '#333' : '#E5E7EB', alignItems: 'center', justifyContent: 'center' },
});
