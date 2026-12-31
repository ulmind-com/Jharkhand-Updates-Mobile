import React, { useEffect, useMemo, useState } from 'react';
import {
    View, Text, TextInput, TouchableOpacity, ScrollView, StyleSheet, Image, Switch, ActivityIndicator,
    Alert, Platform, KeyboardAvoidingView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { ThemeContext } from '../context/ThemeContext';
import { adminApi, errorMessage, invalidateCampaigns, toServerDate, fromServerDate, DEFAULT_ACCENT } from '../services/campaignApi';

const FIELD_TYPES = [
    { id: 'text', label: 'Text', icon: 'text-outline' },
    { id: 'textarea', label: 'Long text', icon: 'reorder-four-outline' },
    { id: 'phone', label: 'Mobile', icon: 'call-outline' },
    { id: 'email', label: 'Email', icon: 'mail-outline' },
    { id: 'number', label: 'Number', icon: 'calculator-outline' },
    { id: 'checkbox', label: 'Checkbox', icon: 'checkbox-outline' },
];
const ACCENTS = ['#0F766E', '#047857', '#B45309', '#BE123C', '#6D28D9', '#1D4ED8', '#111827'];
const DURATIONS = [['1 day', 1], ['3 days', 3], ['1 week', 7], ['2 weeks', 14], ['1 month', 30]];
const PLATFORMS = [['APP', 'App only', 'phone-portrait-outline'], ['WEB', 'Website only', 'globe-outline'], ['BOTH', 'App + Website', 'apps-outline']];

const STANDARD_FIELDS = [
    { key: 'name', label: 'Full name', type: 'text', required: true },
    { key: 'mobile', label: 'Mobile number', type: 'phone', required: true },
    { key: 'email', label: 'Email address', type: 'email', required: true },
    { key: 'liked', label: 'What did you like about the app?', type: 'textarea', required: false },
    { key: 'changes', label: 'What changes should we make?', type: 'textarea', required: false },
    { key: 'consent', label: 'I agree that my details may be used for this campaign and to contact me if I win.', type: 'checkbox', required: true },
];

const pad = (n) => String(n).padStart(2, '0');
const showDate = (d) => (d ? `${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()}` : '');
const showTime = (d) => (d ? `${pad(d.getHours())}:${pad(d.getMinutes())}` : '');
const parseDateTime = (date, time) => {
    const m = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(date.trim());
    const t = /^(\d{1,2}):(\d{2})$/.exec(time.trim() || '00:00');
    if (!m || !t) return null;
    const d = new Date(+m[3], +m[2] - 1, +m[1], +t[1], +t[2]);
    return isNaN(d) || d.getDate() !== +m[1] ? null : d;
};
const notify = (msg) => (Platform.OS === 'web' ? window.alert(msg) : Alert.alert('', msg));
let uid = 0;
const withIds = (fields) => fields.map((f) => ({ ...f, _id: `f${++uid}` }));

export default function AdminCampaignEditScreen({ route, navigation }) {
    const campaignId = route.params?.campaignId;
    const { isDarkMode, colors } = React.useContext(ThemeContext);
    const s = useMemo(() => getStyles(colors, isDarkMode), [colors, isDarkMode]);
    const [loading, setLoading] = useState(!!campaignId);
    const [saving, setSaving] = useState(false);
    const [uploading, setUploading] = useState(false);

    const now = new Date();
    const week = new Date(now.getTime() + 7 * 86400000);
    const [f, setF] = useState({
        title: '', badgeLabel: 'Lucky Draw', tagline: '', description: '', rules: '',
        posterUrl: '', posterPublicId: '', accentColor: DEFAULT_ACCENT, ctaLabel: 'Participate now',
        successTitle: "You're in!", successMessage: 'Your entry has been received. Winners will be contacted on their mobile number. Good luck!',
        platform: 'APP', enabled: true, showPopup: true, oneEntryPerMobile: true,
        startDate: showDate(now), startTime: showTime(now), endDate: showDate(week), endTime: '23:59',
    });
    const [fields, setFields] = useState(withIds(STANDARD_FIELDS));
    const set = (k, v) => setF((o) => ({ ...o, [k]: v }));

    useEffect(() => {
        if (!campaignId) return;
        (async () => {
            try {
                const c = await adminApi.get(campaignId);
                const st = fromServerDate(c.startAt), en = fromServerDate(c.endAt);
                setF({
                    title: c.title || '', badgeLabel: c.badgeLabel || '', tagline: c.tagline || '', description: c.description || '', rules: c.rules || '',
                    posterUrl: c.posterUrl || '', posterPublicId: c.posterPublicId || '', accentColor: c.accentColor || DEFAULT_ACCENT,
                    ctaLabel: c.ctaLabel || '', successTitle: c.successTitle || '', successMessage: c.successMessage || '',
                    platform: c.platform, enabled: !!c.enabled, showPopup: !!c.showPopup, oneEntryPerMobile: !!c.oneEntryPerMobile,
                    startDate: showDate(st), startTime: showTime(st), endDate: showDate(en), endTime: showTime(en),
                });
                setFields(withIds(c.formFields || []));
            } catch (e) {
                notify(errorMessage(e, 'Could not load the campaign'));
                navigation.goBack();
            } finally {
                setLoading(false);
            }
        })();
    }, [campaignId]);

    const pickPoster = async () => {
        const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1, allowsEditing: false });
        if (res.canceled || !res.assets?.[0]) return;
        setUploading(true);
        try {
            const up = await adminApi.uploadPoster(res.assets[0]);
            setF((o) => ({ ...o, posterUrl: up.url, posterPublicId: up.publicId }));
        } catch (e) {
            notify(errorMessage(e, 'Poster upload failed'));
        } finally {
            setUploading(false);
        }
    };

    const applyDuration = (days) => {
        const start = parseDateTime(f.startDate, f.startTime) || new Date();
        const end = new Date(start.getTime() + days * 86400000);
        setF((o) => ({ ...o, endDate: showDate(end), endTime: showTime(end) }));
    };

    const updateField = (id, patch) => setFields((list) => list.map((x) => (x._id === id ? { ...x, ...patch } : x)));
    const moveField = (i, dir) => setFields((list) => {
        const j = i + dir;
        if (j < 0 || j >= list.length) return list;
        const next = [...list];
        [next[i], next[j]] = [next[j], next[i]];
        return next;
    });

    const save = async () => {
        const start = parseDateTime(f.startDate, f.startTime);
        const end = parseDateTime(f.endDate, f.endTime);
        if (!f.title.trim()) return notify('Please enter a title');
        if (!start || !end) return notify('Dates must look like 31-12-2026 and times like 18:30');
        if (end <= start) return notify('End must be after the start');
        if (!fields.length) return notify('Add at least one form field');
        if (fields.some((x) => !x.label.trim())) return notify('Every form field needs a label');
        if (f.accentColor && !/^#[0-9a-fA-F]{6}$/.test(f.accentColor)) return notify('Colour must look like #0F766E');
        const body = {
            title: f.title, badgeLabel: f.badgeLabel, tagline: f.tagline, description: f.description, rules: f.rules,
            posterUrl: f.posterUrl, posterPublicId: f.posterPublicId, accentColor: f.accentColor, ctaLabel: f.ctaLabel,
            successTitle: f.successTitle, successMessage: f.successMessage, platform: f.platform,
            enabled: f.enabled, showPopup: f.showPopup, oneEntryPerMobile: f.oneEntryPerMobile,
            startAt: toServerDate(start), endAt: toServerDate(end),
            formFields: fields.map(({ _id, ...x }) => x),
        };
        setSaving(true);
        try {
            if (campaignId) await adminApi.update(campaignId, body);
            else await adminApi.create(body);
            invalidateCampaigns();
            navigation.goBack();
        } catch (e) {
            notify(errorMessage(e, 'Could not save the campaign'));
        } finally {
            setSaving(false);
        }
    };

    if (loading) return <SafeAreaView style={s.container}><ActivityIndicator style={{ marginTop: 60 }} size="large" color={colors.primary} /></SafeAreaView>;

    const Input = ({ label, k, hint, multiline, max, placeholder }) => (
        <View style={s.field}>
            <Text style={s.label}>{label}</Text>
            <TextInput
                style={[s.input, multiline && { minHeight: 90, textAlignVertical: 'top', paddingTop: 10 }]}
                value={f[k]} onChangeText={(v) => set(k, v)} multiline={multiline} maxLength={max}
                placeholder={placeholder} placeholderTextColor={colors.textDim}
            />
            {!!hint && <Text style={s.hint}>{hint}</Text>}
        </View>
    );

    return (
        <SafeAreaView style={s.container} edges={['top']}>
            <View style={s.header}>
                <TouchableOpacity onPress={() => navigation.goBack()} style={{ padding: 4 }}><Ionicons name="close" size={26} color={colors.text} /></TouchableOpacity>
                <Text style={s.headerTitle}>{campaignId ? 'Edit campaign' : 'New campaign'}</Text>
                <TouchableOpacity onPress={save} disabled={saving || uploading} style={[s.saveBtn, (saving || uploading) && { opacity: 0.6 }]}>
                    {saving ? <ActivityIndicator color="#fff" size="small" /> : <Text style={s.saveText}>Save</Text>}
                </TouchableOpacity>
            </View>
            <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
                <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
                    {/* Poster */}
                    <Section s={s} icon="image-outline" title="Poster" sub="Image or GIF (4:5 works best, e.g. 1080×1350). Shown in the popup and on the campaign page.">
                        {f.posterUrl ? (
                            <View>
                                <Image source={{ uri: f.posterUrl }} style={s.poster} resizeMode="cover" />
                                <View style={s.posterActions}>
                                    <SmallBtn s={s} icon="swap-horizontal" label="Replace" onPress={pickPoster} />
                                    <SmallBtn s={s} icon="trash-outline" label="Remove" danger onPress={() => setF((o) => ({ ...o, posterUrl: '', posterPublicId: '' }))} />
                                </View>
                            </View>
                        ) : (
                            <TouchableOpacity style={s.upload} onPress={pickPoster} disabled={uploading}>
                                {uploading ? <ActivityIndicator color={colors.primary} /> : (
                                    <>
                                        <Ionicons name="cloud-upload-outline" size={30} color={colors.primary} />
                                        <Text style={s.uploadText}>Upload poster / GIF</Text>
                                    </>
                                )}
                            </TouchableOpacity>
                        )}
                        {uploading && f.posterUrl ? <Text style={s.hint}>Uploading…</Text> : null}
                    </Section>

                    {/* Basics */}
                    <Section s={s} icon="megaphone-outline" title="Details">
                        {Input({ label: 'Title *', k: 'title', max: 160, placeholder: 'New Year Lucky Draw' })}
                        {Input({ label: 'Header badge', k: 'badgeLabel', max: 40, hint: 'Short label under the gift icon, e.g. "Lucky Draw"' })}
                        {Input({ label: 'Tagline', k: 'tagline', max: 300, placeholder: 'Download the app and win a gift hamper' })}
                        {Input({ label: 'Description', k: 'description', multiline: true, max: 5000 })}
                        {Input({ label: 'Rules & terms', k: 'rules', multiline: true, max: 10000, hint: 'One rule per line' })}
                    </Section>

                    {/* Timeline */}
                    <Section s={s} icon="calendar-outline" title="Timeline" sub="The campaign shows automatically between these times (IST).">
                        <Text style={s.label}>Starts</Text>
                        <View style={s.dtRow}>
                            <TextInput style={[s.input, { flex: 1.4 }]} value={f.startDate} onChangeText={(v) => set('startDate', v)} placeholder="DD-MM-YYYY" placeholderTextColor={colors.textDim} />
                            <TextInput style={[s.input, { flex: 1 }]} value={f.startTime} onChangeText={(v) => set('startTime', v)} placeholder="HH:mm" placeholderTextColor={colors.textDim} />
                            <TouchableOpacity style={s.nowBtn} onPress={() => { const d = new Date(); setF((o) => ({ ...o, startDate: showDate(d), startTime: showTime(d) })); }}>
                                <Text style={s.nowText}>Now</Text>
                            </TouchableOpacity>
                        </View>
                        <Text style={[s.label, { marginTop: 12 }]}>Ends</Text>
                        <View style={s.dtRow}>
                            <TextInput style={[s.input, { flex: 1.4 }]} value={f.endDate} onChangeText={(v) => set('endDate', v)} placeholder="DD-MM-YYYY" placeholderTextColor={colors.textDim} />
                            <TextInput style={[s.input, { flex: 1 }]} value={f.endTime} onChangeText={(v) => set('endTime', v)} placeholder="HH:mm" placeholderTextColor={colors.textDim} />
                        </View>
                        <View style={s.chips}>
                            {DURATIONS.map(([label, days]) => (
                                <TouchableOpacity key={label} style={s.chip} onPress={() => applyDuration(days)}><Text style={s.chipText}>{label}</Text></TouchableOpacity>
                            ))}
                        </View>
                    </Section>

                    {/* Where */}
                    <Section s={s} icon="eye-outline" title="Where to show">
                        <View style={s.segment}>
                            {PLATFORMS.map(([id, label, icon]) => {
                                const on = f.platform === id;
                                return (
                                    <TouchableOpacity key={id} style={[s.segItem, on && { backgroundColor: colors.primary }]} onPress={() => set('platform', id)}>
                                        <Ionicons name={icon} size={16} color={on ? '#fff' : colors.text} />
                                        <Text style={[s.segText, on && { color: '#fff' }]}>{label}</Text>
                                    </TouchableOpacity>
                                );
                            })}
                        </View>
                        <Toggle s={s} label="Campaign is on" sub="Turn off to pause it without deleting" value={f.enabled} onChange={(v) => set('enabled', v)} />
                        <Toggle s={s} label="Show poster popup" sub="Once a day when the app or website opens" value={f.showPopup} onChange={(v) => set('showPopup', v)} />
                        <Toggle s={s} label="One entry per mobile number" value={f.oneEntryPerMobile} onChange={(v) => set('oneEntryPerMobile', v)} />
                    </Section>

                    {/* Form builder */}
                    <Section s={s} icon="list-outline" title="Entry form" sub="Choose the fields people fill in, and which ones are required.">
                        {fields.map((x, i) => (
                            <View key={x._id} style={s.fieldCard}>
                                <View style={s.fieldTop}>
                                    <Text style={s.fieldNo}>{i + 1}</Text>
                                    <TextInput style={[s.input, { flex: 1 }]} value={x.label} onChangeText={(v) => updateField(x._id, { label: v })} placeholder="Field label" placeholderTextColor={colors.textDim} multiline={x.type === 'checkbox'} />
                                </View>
                                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingVertical: 8 }}>
                                    {FIELD_TYPES.map((t) => {
                                        const on = x.type === t.id;
                                        return (
                                            <TouchableOpacity key={t.id} style={[s.typeChip, on && { backgroundColor: colors.primary, borderColor: colors.primary }]} onPress={() => updateField(x._id, { type: t.id })}>
                                                <Ionicons name={t.icon} size={13} color={on ? '#fff' : colors.textDim} />
                                                <Text style={[s.typeText, on && { color: '#fff' }]}>{t.label}</Text>
                                            </TouchableOpacity>
                                        );
                                    })}
                                </ScrollView>
                                <View style={s.fieldBottom}>
                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                        <Switch value={!!x.required} onValueChange={(v) => updateField(x._id, { required: v })} trackColor={{ true: '#86EFAC', false: '#D1D5DB' }} thumbColor={x.required ? '#16A34A' : '#f4f3f4'} />
                                        <Text style={s.reqText}>{x.required ? 'Required' : 'Optional'}</Text>
                                    </View>
                                    <View style={{ flexDirection: 'row', gap: 4 }}>
                                        <RoundBtn s={s} icon="arrow-up" onPress={() => moveField(i, -1)} disabled={i === 0} />
                                        <RoundBtn s={s} icon="arrow-down" onPress={() => moveField(i, 1)} disabled={i === fields.length - 1} />
                                        <RoundBtn s={s} icon="trash-outline" danger onPress={() => setFields((l) => l.filter((y) => y._id !== x._id))} />
                                    </View>
                                </View>
                            </View>
                        ))}
                        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                            <SmallBtn s={s} icon="add" label="Add field" onPress={() => setFields((l) => [...l, ...withIds([{ label: '', type: 'text', required: false }])])} />
                            <SmallBtn s={s} icon="sparkles-outline" label="Reset to standard" onPress={() => setFields(withIds(STANDARD_FIELDS))} />
                        </View>
                    </Section>

                    {/* Look & messages */}
                    <Section s={s} icon="color-palette-outline" title="Look & messages">
                        <Text style={s.label}>Accent colour</Text>
                        <View style={s.swatches}>
                            {ACCENTS.map((c) => (
                                <TouchableOpacity key={c} onPress={() => set('accentColor', c)} style={[s.swatch, { backgroundColor: c }, f.accentColor === c && s.swatchOn]}>
                                    {f.accentColor === c && <Ionicons name="checkmark" size={16} color="#fff" />}
                                </TouchableOpacity>
                            ))}
                            <TextInput style={[s.input, { width: 100, height: 36, minHeight: 36 }]} value={f.accentColor} onChangeText={(v) => set('accentColor', v)} autoCapitalize="characters" maxLength={7} />
                        </View>
                        {Input({ label: 'Button text', k: 'ctaLabel', max: 60 })}
                        {Input({ label: 'Success title', k: 'successTitle', max: 120 })}
                        {Input({ label: 'Success message', k: 'successMessage', multiline: true, max: 600 })}
                    </Section>

                    <TouchableOpacity onPress={save} disabled={saving || uploading} style={[s.bigSave, (saving || uploading) && { opacity: 0.6 }]}>
                        {saving ? <ActivityIndicator color="#fff" /> : <Text style={s.bigSaveText}>{campaignId ? 'Save changes' : 'Create campaign'}</Text>}
                    </TouchableOpacity>
                </ScrollView>
            </KeyboardAvoidingView>
        </SafeAreaView>
    );
}

const Section = ({ s, icon, title, sub, children }) => (
    <View style={s.section}>
        <View style={s.sectionHead}>
            <Ionicons name={icon} size={18} color={s.sectionIcon.color} />
            <Text style={s.sectionTitle}>{title}</Text>
        </View>
        {!!sub && <Text style={s.sectionSub}>{sub}</Text>}
        {children}
    </View>
);
const Toggle = ({ s, label, sub, value, onChange }) => (
    <View style={s.toggle}>
        <View style={{ flex: 1 }}>
            <Text style={s.toggleLabel}>{label}</Text>
            {!!sub && <Text style={s.hint}>{sub}</Text>}
        </View>
        <Switch value={!!value} onValueChange={onChange} trackColor={{ true: '#86EFAC', false: '#D1D5DB' }} thumbColor={value ? '#16A34A' : '#f4f3f4'} />
    </View>
);
const SmallBtn = ({ s, icon, label, onPress, danger }) => (
    <TouchableOpacity onPress={onPress} style={[s.smallBtn, danger && { borderColor: '#FECACA' }]}>
        <Ionicons name={icon} size={15} color={danger ? '#DC2626' : s.sectionIcon.color} />
        <Text style={[s.smallText, danger && { color: '#DC2626' }]}>{label}</Text>
    </TouchableOpacity>
);
const RoundBtn = ({ s, icon, onPress, disabled, danger }) => (
    <TouchableOpacity onPress={onPress} disabled={disabled} style={[s.roundBtn, disabled && { opacity: 0.35 }]}>
        <Ionicons name={icon} size={15} color={danger ? '#DC2626' : s.sectionIcon.color} />
    </TouchableOpacity>
);

const getStyles = (colors, isDarkMode) => StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, paddingVertical: 10, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
    headerTitle: { fontSize: 18, fontFamily: 'Outfit_700Bold', color: colors.text },
    saveBtn: { backgroundColor: colors.primary, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 999, minWidth: 64, alignItems: 'center' },
    saveText: { color: '#fff', fontSize: 14, fontFamily: 'Outfit_700Bold' },
    scroll: { padding: 16, paddingBottom: 60 },
    section: { backgroundColor: colors.surface, borderRadius: 18, padding: 16, marginBottom: 14, borderWidth: 1, borderColor: isDarkMode ? '#2a2a2a' : '#EEF0F3' },
    sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
    sectionIcon: { color: colors.primary },
    sectionTitle: { fontSize: 16, fontFamily: 'Outfit_700Bold', color: colors.text },
    sectionSub: { fontSize: 12, lineHeight: 17, fontFamily: 'Outfit_400Regular', color: colors.textDim, marginBottom: 10 },
    field: { marginTop: 10 },
    label: { fontSize: 13, fontFamily: 'Outfit_600SemiBold', color: colors.text, marginBottom: 6 },
    hint: { marginTop: 4, fontSize: 11, fontFamily: 'Outfit_400Regular', color: colors.textDim },
    input: { minHeight: 44, borderWidth: 1.5, borderColor: isDarkMode ? '#333' : '#E5E7EB', borderRadius: 12, paddingHorizontal: 12, fontSize: 14, fontFamily: 'Outfit_400Regular', color: colors.text, backgroundColor: isDarkMode ? '#161616' : '#FAFAFA' },
    poster: { width: '100%', aspectRatio: 0.8, borderRadius: 14, backgroundColor: colors.surfaceDeeper },
    posterActions: { flexDirection: 'row', gap: 8, marginTop: 10 },
    upload: { height: 150, borderRadius: 14, borderWidth: 2, borderStyle: 'dashed', borderColor: isDarkMode ? '#3a3a3a' : '#CBD5E1', alignItems: 'center', justifyContent: 'center', gap: 6 },
    uploadText: { fontSize: 14, fontFamily: 'Outfit_600SemiBold', color: colors.primary },
    dtRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
    nowBtn: { paddingHorizontal: 12, height: 44, borderRadius: 12, backgroundColor: colors.surfaceDeeper, justifyContent: 'center' },
    nowText: { fontSize: 13, fontFamily: 'Outfit_600SemiBold', color: colors.text },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
    chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: colors.surfaceDeeper },
    chipText: { fontSize: 12, fontFamily: 'Outfit_600SemiBold', color: colors.text },
    segment: { flexDirection: 'row', gap: 6, backgroundColor: colors.surfaceDeeper, padding: 4, borderRadius: 14, marginBottom: 8 },
    segItem: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingVertical: 9, borderRadius: 10 },
    segText: { fontSize: 12, fontFamily: 'Outfit_600SemiBold', color: colors.text },
    toggle: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
    toggleLabel: { fontSize: 14, fontFamily: 'Outfit_600SemiBold', color: colors.text },
    fieldCard: { borderWidth: 1, borderColor: isDarkMode ? '#2f2f2f' : '#EEF0F3', borderRadius: 14, padding: 10, marginBottom: 10, backgroundColor: isDarkMode ? '#181818' : '#FCFCFD' },
    fieldTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    fieldNo: { width: 22, textAlign: 'center', fontSize: 13, fontFamily: 'Outfit_700Bold', color: colors.textDim },
    typeChip: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderColor: isDarkMode ? '#333' : '#E5E7EB', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
    typeText: { fontSize: 12, fontFamily: 'Outfit_600SemiBold', color: colors.textDim },
    fieldBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    reqText: { fontSize: 12, fontFamily: 'Outfit_600SemiBold', color: colors.text },
    roundBtn: { width: 32, height: 32, borderRadius: 16, borderWidth: 1, borderColor: isDarkMode ? '#333' : '#E5E7EB', alignItems: 'center', justifyContent: 'center' },
    smallBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1, borderColor: isDarkMode ? '#333' : '#E5E7EB', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
    smallText: { fontSize: 13, fontFamily: 'Outfit_600SemiBold', color: colors.text },
    swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 4 },
    swatch: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
    swatchOn: { borderWidth: 3, borderColor: isDarkMode ? '#fff' : '#111827' },
    bigSave: { height: 54, borderRadius: 27, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
    bigSaveText: { color: '#fff', fontSize: 16, fontFamily: 'Outfit_700Bold' },
});
