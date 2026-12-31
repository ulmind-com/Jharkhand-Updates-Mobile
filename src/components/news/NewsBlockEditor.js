import React, { useState } from 'react';
import {
    View, Text, TextInput, TouchableOpacity, StyleSheet, Image, ActivityIndicator, Modal,
    KeyboardAvoidingView, Platform, ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as Haptics from 'expo-haptics';
import Toast from 'react-native-toast-message';
import axios from 'axios';
import { FONT_OPTIONS, fontFor, detectProvider, isHttpUrl } from './newsContent';

const BASE_URL = 'https://api.jharkhandbiharupdates.com/api/v1';
const GREEN = '#10b981';

export const newBlockId = () => `b_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

const tap = () => { if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); };

const PROVIDER_META = {
    youtube: { icon: 'logo-youtube', color: '#ef4444', label: 'YouTube video' },
    twitter: { icon: 'logo-twitter', color: '#111827', label: 'X (Twitter) post' },
    facebook: { icon: 'logo-facebook', color: '#1877f2', label: 'Facebook post' },
    instagram: { icon: 'logo-instagram', color: '#d62976', label: 'Instagram post' },
    link: { icon: 'link', color: '#6b7280', label: 'Link preview' },
};

/**
 * Block-based article editor. `blocks` holds editor blocks (with `id`, and while uploading `localUri`/`uploading`).
 * New blocks are inserted right below the block the author last focused, so images/embeds can go between paragraphs.
 */
export default function NewsBlockEditor({ blocks, setBlocks, fontStyle, setFontStyle, getToken }) {
    const [focusedId, setFocusedId] = useState(null);
    const [linkModal, setLinkModal] = useState(false);
    const [linkUrl, setLinkUrl] = useState('');
    const [linkLoading, setLinkLoading] = useState(false);
    const font = fontFor(fontStyle);

    const insertIndex = () => {
        const i = blocks.findIndex((b) => b.id === focusedId);
        return i === -1 ? blocks.length : i + 1;
    };

    const insert = (block) => {
        tap();
        const idx = insertIndex();
        setBlocks((prev) => [...prev.slice(0, idx), block, ...prev.slice(idx)]);
        setFocusedId(block.id);
        return block.id;
    };

    const update = (id, patch) => setBlocks((prev) => prev.map((b) => (b.id === id ? { ...b, ...patch } : b)));
    const remove = (id) => { tap(); setBlocks((prev) => prev.filter((b) => b.id !== id)); };
    const move = (id, dir) => {
        tap();
        setBlocks((prev) => {
            const i = prev.findIndex((b) => b.id === id);
            const j = i + dir;
            if (i < 0 || j < 0 || j >= prev.length) return prev;
            const next = [...prev];
            [next[i], next[j]] = [next[j], next[i]];
            return next;
        });
    };

    const addImage = async () => {
        const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 0.85 });
        if (res.canceled || !res.assets?.length) return;
        const a = res.assets[0];
        const id = insert({ id: newBlockId(), type: 'image', localUri: a.uri, uploading: true, width: a.width, height: a.height, caption: '' });
        try {
            const token = await getToken();
            const form = new FormData();
            if (Platform.OS === 'web') {
                const blob = await (await fetch(a.uri)).blob();
                form.append('image', blob, a.fileName || `news_${Date.now()}.jpg`);
            } else {
                form.append('image', { uri: a.uri, type: a.mimeType || 'image/jpeg', name: a.fileName || `news_${Date.now()}.jpg` });
            }
            const r = await axios.post(`${BASE_URL}/state-news/upload-image`, form, {
                headers: { 'Content-Type': 'multipart/form-data', Authorization: `Bearer ${token}` },
            });
            update(id, { url: r.data.data.url, publicId: r.data.data.publicId, uploading: false });
        } catch (e) {
            setBlocks((prev) => prev.filter((b) => b.id !== id));
            Toast.show({ type: 'error', text1: 'Image upload failed', text2: e.response?.data?.message || 'Please try again.' });
        }
    };

    const addEmbed = async () => {
        const url = linkUrl.trim();
        if (!isHttpUrl(url)) {
            Toast.show({ type: 'error', text1: 'Invalid link', text2: 'Paste a full link starting with https://' });
            return;
        }
        setLinkLoading(true);
        let preview = {};
        try {
            const token = await getToken();
            const r = await axios.get(`${BASE_URL}/link-preview`, { params: { url }, headers: { Authorization: `Bearer ${token}` } });
            const { url: _u, provider: _p, ...rest } = r.data.data || {};
            preview = rest;
        } catch (e) {
            if (e.response?.status === 400) {
                setLinkLoading(false);
                Toast.show({ type: 'error', text1: 'Cannot embed this link', text2: e.response?.data?.message || '' });
                return;
            }
            // Network/preview failure: still embed it, readers get a plain link card
        }
        setLinkLoading(false);
        setLinkModal(false);
        setLinkUrl('');
        insert({ id: newBlockId(), type: 'embed', url, provider: detectProvider(url), preview });
    };

    const toolBtn = (icon, label, onPress) => (
        <TouchableOpacity key={label} style={styles.toolBtn} onPress={onPress} activeOpacity={0.75}>
            <Ionicons name={icon} size={18} color={GREEN} />
            <Text style={styles.toolLabel}>{label}</Text>
        </TouchableOpacity>
    );

    const blockActions = (b, i) => (
        <View style={styles.actions}>
            <TouchableOpacity onPress={() => move(b.id, -1)} disabled={i === 0} hitSlop={8} style={[styles.actBtn, i === 0 && styles.dim]}>
                <Ionicons name="arrow-up" size={15} color="#6b7280" />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => move(b.id, 1)} disabled={i === blocks.length - 1} hitSlop={8} style={[styles.actBtn, i === blocks.length - 1 && styles.dim]}>
                <Ionicons name="arrow-down" size={15} color="#6b7280" />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => remove(b.id)} hitSlop={8} style={styles.actBtn}>
                <Ionicons name="trash-outline" size={15} color="#ef4444" />
            </TouchableOpacity>
        </View>
    );

    const renderBlock = (b, i) => {
        const focused = b.id === focusedId;
        const onFocus = () => setFocusedId(b.id);
        let label = '';
        let body = null;

        if (b.type === 'paragraph') {
            label = 'Paragraph';
            body = (
                <TextInput
                    style={[styles.paraInput, { fontFamily: font.regular }]}
                    placeholder="Write the paragraph..."
                    placeholderTextColor="#9ca3af"
                    value={b.text}
                    onChangeText={(t) => update(b.id, { text: t })}
                    onFocus={onFocus}
                    multiline
                    textAlignVertical="top"
                />
            );
        } else if (b.type === 'heading') {
            label = b.level === 3 ? 'Subheading (small)' : 'Subheading';
            body = (
                <View>
                    <TextInput
                        style={[b.level === 3 ? styles.h3Input : styles.h2Input, { fontFamily: font.bold }]}
                        placeholder="Write a subheading..."
                        placeholderTextColor="#9ca3af"
                        value={b.text}
                        onChangeText={(t) => update(b.id, { text: t })}
                        onFocus={onFocus}
                        multiline
                    />
                    <View style={styles.levelRow}>
                        {[2, 3].map((lv) => (
                            <TouchableOpacity key={lv} onPress={() => { tap(); update(b.id, { level: lv }); }}
                                style={[styles.levelChip, b.level === lv && styles.levelChipOn]}>
                                <Text style={[styles.levelText, b.level === lv && styles.levelTextOn]}>{lv === 2 ? 'H2 · Large' : 'H3 · Small'}</Text>
                            </TouchableOpacity>
                        ))}
                    </View>
                </View>
            );
        } else if (b.type === 'quote') {
            label = 'Quote';
            body = (
                <View style={styles.quoteBox}>
                    <TextInput style={[styles.quoteInput, { fontFamily: font.regular }]} placeholder="Quoted statement..." placeholderTextColor="#9ca3af"
                        value={b.text} onChangeText={(t) => update(b.id, { text: t })} onFocus={onFocus} multiline />
                    <TextInput style={styles.citeInput} placeholder="Who said it? (optional)" placeholderTextColor="#9ca3af"
                        value={b.cite} onChangeText={(t) => update(b.id, { cite: t })} onFocus={onFocus} />
                </View>
            );
        } else if (b.type === 'image') {
            label = 'Image';
            const ratio = b.width && b.height ? b.width / b.height : 16 / 10;
            body = (
                <View>
                    <View>
                        <Image source={{ uri: b.url || b.localUri }} style={[styles.image, { aspectRatio: Math.max(0.6, Math.min(ratio, 2.2)) }]} />
                        {b.uploading && (
                            <View style={styles.uploadOverlay}>
                                <ActivityIndicator color="#fff" />
                                <Text style={styles.uploadText}>Uploading...</Text>
                            </View>
                        )}
                    </View>
                    <TextInput style={styles.captionInput} placeholder="Add a caption (optional)" placeholderTextColor="#9ca3af"
                        value={b.caption} onChangeText={(t) => update(b.id, { caption: t })} onFocus={onFocus} />
                </View>
            );
        } else if (b.type === 'embed') {
            const meta = PROVIDER_META[b.provider] || PROVIDER_META.link;
            const p = b.preview || {};
            label = meta.label;
            body = (
                <TouchableOpacity activeOpacity={0.9} onPress={onFocus} style={styles.embedCard}>
                    {p.image ? <Image source={{ uri: p.image }} style={styles.embedImage} /> : null}
                    <View style={styles.embedBody}>
                        <View style={styles.embedHead}>
                            <Ionicons name={meta.icon} size={16} color={meta.color} />
                            <Text style={styles.embedSite} numberOfLines={1}>{p.siteName || meta.label}</Text>
                        </View>
                        <Text style={styles.embedTitle} numberOfLines={2}>
                            {(b.provider === 'youtube' || b.provider === 'link') && p.title ? p.title : b.url}
                        </Text>
                        <Text style={styles.embedUrl} numberOfLines={1}>{b.url}</Text>
                    </View>
                </TouchableOpacity>
            );
        }

        return (
            <View key={b.id} style={[styles.block, focused && styles.blockFocused]}>
                <View style={styles.blockHeader}>
                    <Text style={styles.blockLabel}>{label}</Text>
                    {blockActions(b, i)}
                </View>
                {body}
            </View>
        );
    };

    return (
        <View>
            {/* Font */}
            <Text style={styles.sectionLabel}>Article font</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.fontRow}>
                {FONT_OPTIONS.map((f) => {
                    const on = f.key === font.key;
                    return (
                        <TouchableOpacity key={f.key} onPress={() => { tap(); setFontStyle(f.key); }} style={[styles.fontChip, on && styles.fontChipOn]}>
                            <Text style={[styles.fontSample, { fontFamily: f.bold }, on && styles.fontOnText]}>{f.sample}</Text>
                            <Text style={[styles.fontName, on && styles.fontOnText]}>{f.label}</Text>
                        </TouchableOpacity>
                    );
                })}
            </ScrollView>

            {/* Blocks */}
            <Text style={styles.sectionLabel}>Article body *</Text>
            {blocks.length === 0 && (
                <Text style={styles.empty}>Start with a paragraph, then add subheadings, images and embeds where you need them.</Text>
            )}
            {blocks.map(renderBlock)}

            {/* Toolbar */}
            <Text style={styles.toolHint}>
                {focusedId ? 'New items are added below the selected block' : 'New items are added at the end'}
            </Text>
            <View style={styles.toolbar}>
                {toolBtn('text', 'Paragraph', () => insert({ id: newBlockId(), type: 'paragraph', text: '' }))}
                {toolBtn('reorder-three', 'Subheading', () => insert({ id: newBlockId(), type: 'heading', level: 2, text: '' }))}
                {toolBtn('image', 'Image', addImage)}
                {toolBtn('logo-youtube', 'Embed / Link', () => { tap(); setLinkModal(true); })}
                {toolBtn('chatbox-ellipses', 'Quote', () => insert({ id: newBlockId(), type: 'quote', text: '', cite: '' }))}
            </View>

            {/* Embed modal */}
            <Modal visible={linkModal} transparent animationType="fade" onRequestClose={() => setLinkModal(false)}>
                <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modalBg}>
                    <View style={styles.modalCard}>
                        <Text style={styles.modalTitle}>Embed a link</Text>
                        <Text style={styles.modalSub}>YouTube, X (Twitter), Facebook, Instagram or any news/web link. Its featured image or video is shown in the article.</Text>
                        <TextInput
                            style={styles.modalInput}
                            placeholder="https://..."
                            placeholderTextColor="#9ca3af"
                            value={linkUrl}
                            onChangeText={setLinkUrl}
                            autoCapitalize="none"
                            autoCorrect={false}
                            keyboardType="url"
                            autoFocus
                        />
                        <View style={styles.modalBtns}>
                            <TouchableOpacity onPress={() => { setLinkModal(false); setLinkUrl(''); }} style={styles.modalCancel}>
                                <Text style={styles.modalCancelText}>Cancel</Text>
                            </TouchableOpacity>
                            <TouchableOpacity onPress={addEmbed} disabled={linkLoading} style={[styles.modalAdd, linkLoading && { opacity: 0.7 }]}>
                                {linkLoading ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.modalAddText}>Add</Text>}
                            </TouchableOpacity>
                        </View>
                    </View>
                </KeyboardAvoidingView>
            </Modal>
        </View>
    );
}

const styles = StyleSheet.create({
    sectionLabel: { fontSize: 14, fontFamily: 'Outfit_700Bold', color: '#374151', marginBottom: 8, marginTop: 4 },
    fontRow: { gap: 8, paddingBottom: 14 },
    fontChip: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1.5, borderColor: '#e5e7eb', backgroundColor: '#fff', alignItems: 'center', minWidth: 76 },
    fontChipOn: { borderColor: GREEN, backgroundColor: '#ecfdf5' },
    fontSample: { fontSize: 18, color: '#111827' },
    fontName: { fontSize: 11, fontFamily: 'Outfit_600SemiBold', color: '#6b7280', marginTop: 2 },
    fontOnText: { color: '#047857' },
    empty: { fontSize: 13, color: '#9ca3af', fontFamily: 'Outfit_400Regular', marginBottom: 10, lineHeight: 19 },
    block: { backgroundColor: '#fff', borderRadius: 16, borderWidth: 1.5, borderColor: '#f1f5f9', padding: 12, marginBottom: 10 },
    blockFocused: { borderColor: GREEN },
    blockHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
    blockLabel: { fontSize: 11, fontFamily: 'Outfit_700Bold', color: '#9ca3af', letterSpacing: 0.6, textTransform: 'uppercase' },
    actions: { flexDirection: 'row', gap: 4 },
    actBtn: { width: 28, height: 28, borderRadius: 8, backgroundColor: '#f3f4f6', alignItems: 'center', justifyContent: 'center' },
    dim: { opacity: 0.35 },
    paraInput: { fontSize: 16, lineHeight: 26, color: '#111827', minHeight: 70, padding: 0 },
    h2Input: { fontSize: 21, lineHeight: 29, color: '#111827', padding: 0 },
    h3Input: { fontSize: 18, lineHeight: 25, color: '#111827', padding: 0 },
    levelRow: { flexDirection: 'row', gap: 6, marginTop: 8 },
    levelChip: { paddingVertical: 5, paddingHorizontal: 10, borderRadius: 10, backgroundColor: '#f3f4f6' },
    levelChipOn: { backgroundColor: '#d1fae5' },
    levelText: { fontSize: 12, fontFamily: 'Outfit_600SemiBold', color: '#6b7280' },
    levelTextOn: { color: '#047857' },
    quoteBox: { borderLeftWidth: 3, borderLeftColor: GREEN, paddingLeft: 10 },
    quoteInput: { fontSize: 16, lineHeight: 25, color: '#111827', fontStyle: 'italic', padding: 0, minHeight: 40 },
    citeInput: { fontSize: 13, color: '#374151', fontFamily: 'Outfit_500Medium', paddingVertical: 6, padding: 0, marginTop: 4 },
    image: { width: '100%', borderRadius: 12, backgroundColor: '#e5e7eb' },
    uploadOverlay: { ...StyleSheet.absoluteFillObject, borderRadius: 12, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
    uploadText: { color: '#fff', fontFamily: 'Outfit_600SemiBold', marginTop: 6, fontSize: 13 },
    captionInput: { fontSize: 13, color: '#374151', fontFamily: 'Outfit_400Regular', marginTop: 8, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
    embedCard: { borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: '#e5e7eb', flexDirection: 'row' },
    embedImage: { width: 96, height: 96, backgroundColor: '#e5e7eb' },
    embedBody: { flex: 1, padding: 10, justifyContent: 'center' },
    embedHead: { flexDirection: 'row', alignItems: 'center', gap: 5 },
    embedSite: { fontSize: 11, fontFamily: 'Outfit_700Bold', color: '#6b7280', flexShrink: 1 },
    embedTitle: { fontSize: 14, fontFamily: 'Outfit_600SemiBold', color: '#111827', marginTop: 4 },
    embedUrl: { fontSize: 11, color: '#9ca3af', marginTop: 3, fontFamily: 'Outfit_400Regular' },
    toolHint: { fontSize: 11, color: '#9ca3af', fontFamily: 'Outfit_500Medium', marginTop: 4, marginBottom: 6 },
    toolbar: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 18 },
    toolBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 12, backgroundColor: '#ecfdf5', borderWidth: 1, borderColor: '#a7f3d0' },
    toolLabel: { fontSize: 13, fontFamily: 'Outfit_600SemiBold', color: '#047857' },
    modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 22 },
    modalCard: { backgroundColor: '#fff', borderRadius: 20, padding: 20 },
    modalTitle: { fontSize: 18, fontFamily: 'Outfit_700Bold', color: '#111827' },
    modalSub: { fontSize: 13, color: '#6b7280', fontFamily: 'Outfit_400Regular', marginTop: 6, lineHeight: 19 },
    modalInput: { borderWidth: 1.5, borderColor: '#e5e7eb', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, marginTop: 14, color: '#111827' },
    modalBtns: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 16 },
    modalCancel: { paddingVertical: 11, paddingHorizontal: 18 },
    modalCancelText: { fontSize: 15, fontFamily: 'Outfit_600SemiBold', color: '#6b7280' },
    modalAdd: { backgroundColor: GREEN, paddingVertical: 11, paddingHorizontal: 22, borderRadius: 12, minWidth: 80, alignItems: 'center' },
    modalAddText: { fontSize: 15, fontFamily: 'Outfit_700Bold', color: '#fff' },
});
