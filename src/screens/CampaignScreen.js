import React, { useEffect, useMemo, useState } from 'react';
import {
    View, Text, Image, TextInput, TouchableOpacity, ScrollView, StyleSheet, ActivityIndicator,
    KeyboardAvoidingView, Platform, useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { View as MotiView } from 'moti';
import * as Haptics from 'expo-haptics';
import axios from 'axios';
import { ThemeContext } from '../context/ThemeContext';
import {
    API_BASE, getToken, fetchLiveCampaigns, submitEntry, markEntered, getEnteredId,
    errorMessage, formatDay, timeLeft, DEFAULT_ACCENT,
} from '../services/campaignApi';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const normaliseMobile = (s) => {
    let d = String(s || '').replace(/\D/g, '');
    if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
    if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
    return d;
};

function validate(fields, values) {
    const errors = {};
    fields.forEach((f) => {
        const v = values[f.key];
        if (f.type === 'checkbox') {
            if (f.required && !v) errors[f.key] = 'Please accept to continue';
            return;
        }
        const s = String(v ?? '').trim();
        if (!s) {
            if (f.required) errors[f.key] = `${f.label} is required`;
            return;
        }
        if (f.type === 'phone' && !/^[6-9]\d{9}$/.test(normaliseMobile(s))) errors[f.key] = 'Enter a valid 10-digit mobile number';
        if (f.type === 'email' && !EMAIL.test(s)) errors[f.key] = 'Enter a valid email address';
        if (f.type === 'number' && !/^-?\d+(\.\d+)?$/.test(s)) errors[f.key] = `${f.label} must be a number`;
    });
    return errors;
}

export default function CampaignScreen({ route, navigation }) {
    const { campaignId } = route.params || {};
    const { isDarkMode, colors } = React.useContext(ThemeContext);
    const { width } = useWindowDimensions();
    const [campaign, setCampaign] = useState(null);
    const [loading, setLoading] = useState(true);
    const [values, setValues] = useState({});
    const [errors, setErrors] = useState({});
    const [submitting, setSubmitting] = useState(false);
    const [serverError, setServerError] = useState('');
    const [doneId, setDoneId] = useState(null);
    const [rulesOpen, setRulesOpen] = useState(false);

    const accent = campaign?.accentColor || DEFAULT_ACCENT;
    const s = useMemo(() => getStyles(colors, isDarkMode, accent), [colors, isDarkMode, accent]);
    const fields = campaign?.formFields || [];
    const rules = useMemo(() => (campaign?.rules || '').split('\n').map((r) => r.replace(/^\s*[-•*\d.)]+\s*/, '').trim()).filter(Boolean), [campaign]);

    useEffect(() => {
        let alive = true;
        (async () => {
            const list = await fetchLiveCampaigns(true);
            const c = list.find((x) => String(x.id) === String(campaignId)) || (campaignId ? null : list[0]);
            if (!alive) return;
            setCampaign(c || null);
            setLoading(false);
            if (!c) return;
            const entered = await getEnteredId(c.id);
            if (alive && entered) setDoneId(entered);
            // Prefill from the profile when signed in
            try {
                const token = await getToken();
                if (!token) return;
                const res = await axios.get(`${API_BASE}/user/profile`, { headers: { Authorization: `Bearer ${token}` } });
                const p = res.data?.data || {};
                const pre = {};
                (c.formFields || []).forEach((f) => {
                    if (f.type === 'email' && p.email) pre[f.key] = p.email;
                    if (f.type === 'phone' && (p.phoneNumber || p.phone || p.mobile)) pre[f.key] = String(p.phoneNumber || p.phone || p.mobile);
                    if (f.type === 'text' && /name/.test(f.key) && (p.fullName || p.name)) pre[f.key] = p.fullName || p.name;
                });
                if (alive) setValues((v) => ({ ...pre, ...v }));
            } catch { /* prefill is optional */ }
        })();
        return () => { alive = false; };
    }, [campaignId]);

    const setValue = (key, v) => {
        setValues((old) => ({ ...old, [key]: v }));
        if (errors[key]) setErrors((e) => ({ ...e, [key]: undefined }));
        setServerError('');
    };

    const onSubmit = async () => {
        const errs = validate(fields, values);
        setErrors(errs);
        if (Object.keys(errs).length) {
            if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
            return;
        }
        setSubmitting(true);
        setServerError('');
        try {
            const answers = {};
            fields.forEach((f) => {
                const v = values[f.key];
                if (f.type === 'checkbox') answers[f.key] = !!v;
                else if (v != null && String(v).trim()) answers[f.key] = f.type === 'phone' ? normaliseMobile(v) : String(v).trim();
            });
            const res = await submitEntry(campaign.id, answers);
            await markEntered(campaign.id, res?.entryCode || 'done');
            setDoneId(res?.entryCode || 'done');
            if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        } catch (e) {
            const msg = errorMessage(e);
            if (e?.response?.status === 409) {
                await markEntered(campaign.id, 'already');
                setDoneId('already');
            } else {
                setServerError(msg);
            }
        } finally {
            setSubmitting(false);
        }
    };

    const Header = (
        <View style={s.header}>
            <TouchableOpacity onPress={() => navigation.goBack()} style={s.backBtn} hitSlop={10}>
                <Ionicons name="chevron-back" size={26} color={colors.text} />
            </TouchableOpacity>
            <Text style={s.headerTitle} numberOfLines={1}>{campaign?.badgeLabel || 'Campaign'}</Text>
            <View style={{ width: 34 }} />
        </View>
    );

    if (loading) {
        return (
            <SafeAreaView style={s.container} edges={['top']}>
                {Header}
                <View style={s.center}><ActivityIndicator size="large" color={accent} /></View>
            </SafeAreaView>
        );
    }

    if (!campaign) {
        return (
            <SafeAreaView style={s.container} edges={['top']}>
                {Header}
                <View style={s.center}>
                    <Ionicons name="gift-outline" size={56} color={colors.textDim} />
                    <Text style={s.emptyTitle}>This campaign has ended</Text>
                    <Text style={s.emptyText}>Keep the app updated — new offers and lucky draws are coming soon.</Text>
                </View>
            </SafeAreaView>
        );
    }

    const posterW = Math.min(width - 32, 480);

    return (
        <SafeAreaView style={s.container} edges={['top']}>
            {Header}
            <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
                <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
                    {campaign.posterUrl ? (
                        <MotiView from={{ opacity: 0, translateY: 12 }} animate={{ opacity: 1, translateY: 0 }} style={{ alignSelf: 'center' }}>
                            <Image source={{ uri: campaign.posterUrl }} style={[s.poster, { width: posterW, height: posterW * 1.25 }]} resizeMode="cover" />
                        </MotiView>
                    ) : null}

                    <View style={s.metaRow}>
                        <View style={[s.chip, { backgroundColor: accent + '1A' }]}>
                            <View style={[s.liveDot, { backgroundColor: accent }]} />
                            <Text style={[s.chipText, { color: accent }]}>{timeLeft(campaign.endAt)}</Text>
                        </View>
                        <Text style={s.dates}>{formatDay(campaign.startAt)} – {formatDay(campaign.endAt)}</Text>
                    </View>

                    <Text style={s.title}>{campaign.title}</Text>
                    {!!campaign.tagline && <Text style={s.tagline}>{campaign.tagline}</Text>}
                    {!!campaign.description && <Text style={s.desc}>{campaign.description}</Text>}

                    {rules.length > 0 && (
                        <View style={s.card}>
                            <TouchableOpacity style={s.cardHead} onPress={() => setRulesOpen(!rulesOpen)} activeOpacity={0.7}>
                                <View style={[s.cardIcon, { backgroundColor: accent + '1A' }]}>
                                    <Ionicons name="document-text-outline" size={18} color={accent} />
                                </View>
                                <Text style={s.cardTitle}>Rules & Terms</Text>
                                <Ionicons name={rulesOpen ? 'chevron-up' : 'chevron-down'} size={20} color={colors.textDim} />
                            </TouchableOpacity>
                            {(rulesOpen ? rules : rules.slice(0, 3)).map((r, i) => (
                                <View key={i} style={s.ruleRow}>
                                    <View style={[s.ruleNum, { borderColor: accent }]}><Text style={[s.ruleNumText, { color: accent }]}>{i + 1}</Text></View>
                                    <Text style={s.ruleText}>{r}</Text>
                                </View>
                            ))}
                            {!rulesOpen && rules.length > 3 && (
                                <TouchableOpacity onPress={() => setRulesOpen(true)}>
                                    <Text style={[s.more, { color: accent }]}>Show all {rules.length} rules</Text>
                                </TouchableOpacity>
                            )}
                        </View>
                    )}

                    {doneId ? (
                        <MotiView from={{ opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: 'spring', damping: 14 }} style={[s.card, s.successCard]}>
                            <View style={s.tickWrap}>
                                <MotiView
                                    from={{ scale: 0.6, opacity: 0.7 }}
                                    animate={{ scale: 1.5, opacity: 0 }}
                                    transition={{ type: 'timing', duration: 1400, loop: true }}
                                    style={[s.ripple, { backgroundColor: accent }]}
                                />
                                <MotiView from={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', damping: 9, delay: 150 }} style={[s.tick, { backgroundColor: accent }]}>
                                    <Ionicons name="checkmark" size={44} color="#fff" />
                                </MotiView>
                            </View>
                            <Text style={s.successTitle}>
                                {doneId === 'already' ? "You're already in!" : (campaign.successTitle || "You're in!")}
                            </Text>
                            <Text style={s.successText}>
                                {doneId === 'already'
                                    ? 'This mobile number is already registered for this campaign. Winners will be contacted on it.'
                                    : (campaign.successMessage || 'Your entry has been received. Good luck!')}
                            </Text>
                            {/^JU-\d+$/.test(String(doneId)) && (
                                <View style={s.refBox}>
                                    <Text style={s.refLabel}>Your entry number</Text>
                                    <Text style={[s.refCode, { color: accent }]} selectable>{doneId}</Text>
                                    <Text style={s.refHint}>Take a screenshot — winners are verified with this number.</Text>
                                </View>
                            )}
                            <TouchableOpacity style={[s.secondaryBtn, { borderColor: accent }]} onPress={() => navigation.goBack()}>
                                <Text style={[s.secondaryText, { color: accent }]}>Back to news</Text>
                            </TouchableOpacity>
                        </MotiView>
                    ) : (
                        <View style={s.card}>
                            <View style={s.cardHead}>
                                <View style={[s.cardIcon, { backgroundColor: accent + '1A' }]}>
                                    <Ionicons name="create-outline" size={18} color={accent} />
                                </View>
                                <Text style={s.cardTitle}>Fill in your details</Text>
                            </View>

                            {fields.map((f) => (f.type === 'checkbox' ? (
                                <TouchableOpacity key={f.key} style={s.checkRow} onPress={() => setValue(f.key, !values[f.key])} activeOpacity={0.7}>
                                    <View style={[s.checkbox, values[f.key] && { backgroundColor: accent, borderColor: accent }, errors[f.key] && { borderColor: colors.danger }]}>
                                        {values[f.key] && <Ionicons name="checkmark" size={15} color="#fff" />}
                                    </View>
                                    <Text style={s.checkLabel}>{f.label}{f.required ? ' *' : ''}</Text>
                                </TouchableOpacity>
                            ) : (
                                <View key={f.key} style={s.field}>
                                    <Text style={s.label}>
                                        {f.label}{f.required ? <Text style={{ color: colors.danger }}> *</Text> : <Text style={s.optional}>  (optional)</Text>}
                                    </Text>
                                    <View style={[s.inputWrap, errors[f.key] && { borderColor: colors.danger }]}>
                                        {f.type === 'phone' && <Text style={s.prefix}>+91</Text>}
                                        <TextInput
                                            style={[s.input, f.type === 'textarea' && s.textarea]}
                                            value={values[f.key] ? String(values[f.key]) : ''}
                                            onChangeText={(t) => setValue(f.key, t)}
                                            placeholder={f.placeholder || (f.type === 'phone' ? '10-digit mobile number' : f.type === 'email' ? 'you@example.com' : '')}
                                            placeholderTextColor={colors.textDim}
                                            keyboardType={f.type === 'phone' ? 'phone-pad' : f.type === 'email' ? 'email-address' : f.type === 'number' ? 'numeric' : 'default'}
                                            autoCapitalize={f.type === 'email' ? 'none' : f.type === 'text' ? 'words' : 'sentences'}
                                            autoCorrect={f.type === 'textarea'}
                                            maxLength={f.type === 'textarea' ? 2000 : f.type === 'phone' ? 14 : 200}
                                            multiline={f.type === 'textarea'}
                                            textAlignVertical={f.type === 'textarea' ? 'top' : 'center'}
                                        />
                                    </View>
                                    {!!errors[f.key] && <Text style={s.error}>{errors[f.key]}</Text>}
                                </View>
                            )))}
                            {fields.filter((f) => f.type === 'checkbox').some((f) => errors[f.key]) && (
                                <Text style={s.error}>Please accept the consent to continue</Text>
                            )}

                            {!!serverError && (
                                <View style={s.serverError}>
                                    <Ionicons name="alert-circle" size={18} color={colors.danger} />
                                    <Text style={s.serverErrorText}>{serverError}</Text>
                                </View>
                            )}

                            <TouchableOpacity style={[s.submit, { backgroundColor: accent }, submitting && { opacity: 0.7 }]} onPress={onSubmit} disabled={submitting} activeOpacity={0.85}>
                                {submitting ? <ActivityIndicator color="#fff" /> : (
                                    <>
                                        <Text style={s.submitText}>{campaign.ctaLabel || 'Submit'}</Text>
                                        <Ionicons name="arrow-forward" size={18} color="#fff" />
                                    </>
                                )}
                            </TouchableOpacity>
                            <Text style={s.privacy}>
                                <Ionicons name="lock-closed" size={11} color={colors.textDim} /> Your details are used only for this campaign and to contact winners.
                            </Text>
                        </View>
                    )}
                </ScrollView>
            </KeyboardAvoidingView>
        </SafeAreaView>
    );
}

const getStyles = (colors, isDarkMode) => StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, paddingVertical: 10, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
    backBtn: { padding: 4 },
    headerTitle: { flex: 1, textAlign: 'center', fontSize: 18, fontFamily: 'Outfit_700Bold', color: colors.text },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
    emptyTitle: { marginTop: 14, fontSize: 20, fontFamily: 'Outfit_700Bold', color: colors.text },
    emptyText: { marginTop: 6, fontSize: 14, fontFamily: 'Outfit_400Regular', color: colors.textDim, textAlign: 'center', lineHeight: 20 },
    scroll: { padding: 16, paddingBottom: 48 },
    poster: { borderRadius: 20, backgroundColor: isDarkMode ? '#1f2937' : '#e5e7eb' },
    metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 16, flexWrap: 'wrap', gap: 8 },
    chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
    liveDot: { width: 7, height: 7, borderRadius: 4 },
    chipText: { fontSize: 12, fontFamily: 'Outfit_700Bold' },
    dates: { fontSize: 12, fontFamily: 'Outfit_500Medium', color: colors.textDim },
    title: { marginTop: 12, fontSize: 24, lineHeight: 30, fontFamily: 'Outfit_700Bold', color: colors.text },
    tagline: { marginTop: 4, fontSize: 16, lineHeight: 22, fontFamily: 'Outfit_500Medium', color: colors.textDim },
    desc: { marginTop: 10, fontSize: 15, lineHeight: 23, fontFamily: 'Outfit_400Regular', color: colors.text },
    card: { marginTop: 16, backgroundColor: colors.surface, borderRadius: 18, padding: 16, borderWidth: 1, borderColor: isDarkMode ? '#2a2a2a' : '#EEF0F3' },
    cardHead: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
    cardIcon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
    cardTitle: { flex: 1, fontSize: 16, fontFamily: 'Outfit_700Bold', color: colors.text },
    ruleRow: { flexDirection: 'row', gap: 10, marginBottom: 10, alignItems: 'flex-start' },
    ruleNum: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
    ruleNumText: { fontSize: 11, fontFamily: 'Outfit_700Bold' },
    ruleText: { flex: 1, fontSize: 14, lineHeight: 21, fontFamily: 'Outfit_400Regular', color: colors.text },
    more: { fontSize: 13, fontFamily: 'Outfit_600SemiBold', marginTop: 2 },
    field: { marginBottom: 14 },
    label: { fontSize: 14, fontFamily: 'Outfit_600SemiBold', color: colors.text, marginBottom: 6 },
    optional: { fontSize: 12, fontFamily: 'Outfit_400Regular', color: colors.textDim },
    inputWrap: { flexDirection: 'row', alignItems: 'center', borderWidth: 1.5, borderColor: isDarkMode ? '#333' : '#E5E7EB', borderRadius: 12, backgroundColor: isDarkMode ? '#161616' : '#FAFAFA', paddingHorizontal: 12 },
    prefix: { fontSize: 15, fontFamily: 'Outfit_600SemiBold', color: colors.textDim, marginRight: 8 },
    input: { flex: 1, minHeight: 48, fontSize: 15, fontFamily: 'Outfit_400Regular', color: colors.text, paddingVertical: 10 },
    textarea: { minHeight: 96 },
    error: { marginTop: 5, fontSize: 12, fontFamily: 'Outfit_500Medium', color: colors.danger },
    checkRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: 12, marginTop: 2 },
    checkbox: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: isDarkMode ? '#555' : '#CBD5E1', alignItems: 'center', justifyContent: 'center', marginTop: 1 },
    checkLabel: { flex: 1, fontSize: 13, lineHeight: 19, fontFamily: 'Outfit_400Regular', color: colors.text },
    serverError: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#FEF2F2', borderRadius: 10, padding: 10, marginBottom: 10 },
    serverErrorText: { flex: 1, fontSize: 13, fontFamily: 'Outfit_500Medium', color: '#B91C1C' },
    submit: { height: 54, borderRadius: 27, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 6 },
    submitText: { color: '#fff', fontSize: 16, fontFamily: 'Outfit_700Bold' },
    privacy: { marginTop: 10, textAlign: 'center', fontSize: 11, fontFamily: 'Outfit_400Regular', color: colors.textDim },
    successCard: { alignItems: 'center', paddingVertical: 28 },
    tickWrap: { width: 96, height: 96, alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
    ripple: { position: 'absolute', width: 84, height: 84, borderRadius: 42 },
    tick: { width: 84, height: 84, borderRadius: 42, alignItems: 'center', justifyContent: 'center' },
    successTitle: { fontSize: 22, fontFamily: 'Outfit_700Bold', color: colors.text, textAlign: 'center' },
    successText: { marginTop: 6, fontSize: 14, lineHeight: 21, fontFamily: 'Outfit_400Regular', color: colors.textDim, textAlign: 'center', paddingHorizontal: 8 },
    refBox: { marginTop: 16, alignItems: 'center', backgroundColor: colors.surfaceDeeper, borderRadius: 14, paddingVertical: 12, paddingHorizontal: 18, borderWidth: 1, borderStyle: 'dashed', borderColor: isDarkMode ? '#444' : '#CBD5E1' },
    refLabel: { fontSize: 11, fontFamily: 'Outfit_600SemiBold', color: colors.textDim, letterSpacing: 0.5, textTransform: 'uppercase' },
    refCode: { fontSize: 26, fontFamily: 'Outfit_700Bold', letterSpacing: 2, marginTop: 2 },
    refHint: { fontSize: 11, fontFamily: 'Outfit_400Regular', color: colors.textDim, marginTop: 4, textAlign: 'center' },
    ref: { marginTop: 10, fontSize: 13, fontFamily: 'Outfit_600SemiBold', color: colors.text, backgroundColor: colors.surfaceDeeper, paddingHorizontal: 12, paddingVertical: 5, borderRadius: 999, overflow: 'hidden' },
    secondaryBtn: { marginTop: 18, borderWidth: 1.5, borderRadius: 24, paddingHorizontal: 22, paddingVertical: 10 },
    secondaryText: { fontSize: 14, fontFamily: 'Outfit_700Bold' },
});
