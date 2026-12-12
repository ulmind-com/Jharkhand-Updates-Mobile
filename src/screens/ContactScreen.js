import React from 'react';
import {
    View, Text, StyleSheet, TouchableOpacity, ScrollView, Linking, Platform, SafeAreaView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

// ── Contact details (News & Magazines policy requires visible contact info) ──
const CONTACT = {
    publisher: 'ULMIND',
    appName: 'Jharkhand Updates',
    email: 'support@jharkhandbiharupdates.com',
    phoneDisplay: '+91 98019 89344',
    phoneDial: '+919801989344',
    website: 'https://jharkhandupdates.com',
};

export default function ContactScreen({ navigation }) {
    const openEmail = () => Linking.openURL(`mailto:${CONTACT.email}`);
    const openPhone = () => Linking.openURL(`tel:${CONTACT.phoneDial}`);
    const openWebsite = () => Linking.openURL(CONTACT.website);

    const Row = ({ icon, color, bg, label, value, onPress }) => (
        <TouchableOpacity style={styles.row} onPress={onPress} activeOpacity={0.7}>
            <View style={[styles.iconBox, { backgroundColor: bg }]}>
                <Ionicons name={icon} size={22} color={color} />
            </View>
            <View style={{ flex: 1 }}>
                <Text style={styles.rowLabel}>{label}</Text>
                <Text style={styles.rowValue}>{value}</Text>
            </View>
            <Ionicons name="open-outline" size={18} color="#9ca3af" />
        </TouchableOpacity>
    );

    return (
        <SafeAreaView style={styles.safe}>
            <View style={styles.header}>
                <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
                    <Ionicons name="arrow-back" size={24} color="#111827" />
                </TouchableOpacity>
                <Text style={styles.headerTitle}>Contact Us</Text>
                <View style={{ width: 24 }} />
            </View>

            <ScrollView contentContainerStyle={styles.body}>
                <View style={styles.hero}>
                    <View style={styles.logoCircle}>
                        <Ionicons name="newspaper" size={30} color="#059669" />
                    </View>
                    <Text style={styles.appName}>{CONTACT.appName}</Text>
                    <Text style={styles.publisher}>Published by {CONTACT.publisher}</Text>
                </View>

                <Text style={styles.sectionTitle}>Get in touch</Text>

                <Row icon="mail" color="#059669" bg="#dcfce7"
                    label="Email" value={CONTACT.email} onPress={openEmail} />
                <Row icon="call" color="#2563eb" bg="#dbeafe"
                    label="Phone" value={CONTACT.phoneDisplay} onPress={openPhone} />
                <Row icon="globe" color="#d97706" bg="#fef3c7"
                    label="Website" value={CONTACT.website} onPress={openWebsite} />

                <Text style={styles.sectionTitle}>About</Text>
                <View style={styles.aboutCard}>
                    <Text style={styles.aboutText}>
                        {CONTACT.appName} is a local news and community platform bringing you the
                        latest news, jobs, events, properties and updates from Jharkhand & Bihar.
                        For any questions, feedback, or content concerns, reach out to us using the
                        details above — we usually respond within 24-48 hours.
                    </Text>
                </View>

                <Text style={styles.copyright}>© {new Date().getFullYear()} {CONTACT.publisher}. All rights reserved.</Text>
            </ScrollView>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safe: { flex: 1, backgroundColor: '#f9fafb' },
    header: {
        flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
        paddingHorizontal: 16, paddingVertical: 14, backgroundColor: '#fff',
        borderBottomWidth: 1, borderBottomColor: '#f0f0f0',
        ...(Platform.OS === 'android' ? { paddingTop: 16 } : {}),
    },
    backBtn: { width: 24 },
    headerTitle: { fontSize: 20, fontFamily: 'Outfit_700Bold', color: '#111827' },
    body: { padding: 20, paddingBottom: 40 },
    hero: { alignItems: 'center', marginBottom: 28 },
    logoCircle: {
        width: 64, height: 64, borderRadius: 32, backgroundColor: '#dcfce7',
        alignItems: 'center', justifyContent: 'center', marginBottom: 12,
    },
    appName: { fontSize: 22, fontFamily: 'Outfit_700Bold', color: '#111827' },
    publisher: { fontSize: 14, fontFamily: 'Outfit_400Regular', color: '#6b7280', marginTop: 2 },
    sectionTitle: {
        fontSize: 14, fontFamily: 'Outfit_700Bold', color: '#6b7280',
        textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 12, marginTop: 8,
    },
    row: {
        flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff',
        borderRadius: 16, padding: 14, marginBottom: 12,
        borderWidth: 1, borderColor: '#f0f0f0',
    },
    iconBox: {
        width: 44, height: 44, borderRadius: 12,
        alignItems: 'center', justifyContent: 'center', marginRight: 14,
    },
    rowLabel: { fontSize: 13, fontFamily: 'Outfit_400Regular', color: '#9ca3af' },
    rowValue: { fontSize: 15, fontFamily: 'Outfit_700Bold', color: '#111827', marginTop: 1 },
    aboutCard: {
        backgroundColor: '#fff', borderRadius: 16, padding: 16,
        borderWidth: 1, borderColor: '#f0f0f0',
    },
    aboutText: { fontSize: 14, fontFamily: 'Outfit_400Regular', color: '#4b5563', lineHeight: 22 },
    copyright: { textAlign: 'center', fontSize: 12, color: '#9ca3af', marginTop: 24, fontFamily: 'Outfit_400Regular' },
});
