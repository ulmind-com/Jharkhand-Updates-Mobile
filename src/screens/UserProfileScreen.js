import React, { useState, useEffect } from 'react';
import { Vibration, View, Text, ScrollView, Image, TouchableOpacity, StyleSheet, ActivityIndicator, Alert, Platform, Modal, TextInput, Linking } from 'react-native';
import axios from 'axios';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as SecureStore from 'expo-secure-store';
import Toast from 'react-native-toast-message';
import { Switch } from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { View as MotiView, AnimatePresence } from 'moti';
import * as Haptics from 'expo-haptics';
import { useCallback } from 'react';
import { ProfileSkeleton } from '../components/Skeletons';
import { ThemeContext } from '../context/ThemeContext';
import * as ImagePicker from 'expo-image-picker';

const BASE_URL = 'https://api.jharkhandbiharupdates.com/api/v1';
const ULMIND_LOGO = require('../../assets/ulmind.png');

export default function UserProfileScreen() {
    const navigation = useNavigation();
    const { isDarkMode, toggleTheme, colors } = React.useContext(ThemeContext);
    const styles = getStyles(colors, isDarkMode);

    const [profile, setProfile] = useState(null);
    const [stats, setStats] = useState(null);
    const [loading, setLoading] = useState(true);
    const [totalPending, setTotalPending] = useState(0);

    const [isEditModalVisible, setEditModalVisible] = useState(false);
    const [formData, setFormData] = useState({ firstName: '', lastName: '' });
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [isUploadingImage, setIsUploadingImage] = useState(false);
    const [successPopup, setSuccessPopup] = useState({ visible: false, title: '', message: '' });

    useFocusEffect(
        useCallback(() => {
            fetchUserData();
        }, [])
    );

    useFocusEffect(
        useCallback(() => {
            if (profile?.role === 'ADMIN') {
                const fetchPending = async () => {
                    try {
                        const token = Platform.OS === 'web' ? localStorage.getItem('accessToken') : await SecureStore.getItemAsync('accessToken');
                        if (!token) return;

                        const fetchCount = async (categoryStr) => {
                            try {
                                const endpoint = categoryStr === 'promotions' ? 'admin/vendors/pending' : `${categoryStr}/pending`;
                                const res = await axios.get(`${BASE_URL}/${endpoint}`, {
                                    headers: { Authorization: `Bearer ${token}` }
                                });
                                return (categoryStr === 'promotions' ? res.data.vendors || res.data.data || [] : res.data.data || []).length;
                            } catch (e) {
                                return 0;
                            }
                        };

                        const counts = await Promise.all(['jobs', 'events', 'properties', 'community', 'promotions'].map(fetchCount));
                        const total = counts.reduce((a, b) => a + b, 0);
                        setTotalPending(total);
                    } catch (e) { }
                };
                fetchPending();
            }
        }, [profile?.role])
    );

    const fetchUserData = async () => {
        try {
            let token = null;
            if (Platform.OS === 'web') {
                token = localStorage.getItem('accessToken');
            } else {
                token = await SecureStore.getItemAsync('accessToken');
            }

            if (!token) {
                navigation.replace('Login');
                return;
            }

            const headers = { Authorization: `Bearer ${token}` };

            const [profileRes, statsRes] = await Promise.all([
                axios.get(`${BASE_URL}/user/profile`, { headers }),
                axios.get(`${BASE_URL}/user/stats`, { headers })
            ]);

            const userData = profileRes.data.data;
            setProfile(userData);
            setStats(statsRes.data.data);
            setFormData({ firstName: userData.firstName || '', lastName: userData.lastName || '' });

            // Sync User Name for Weather Widget
            if (userData?.fullName) {
                if (Platform.OS === 'web') {
                    localStorage.setItem('userName', userData.fullName);
                } else {
                    await SecureStore.setItemAsync('userName', userData.fullName);
                }
            }
        } catch (error) {
            console.error("Error fetching user data:", error);
            Toast.show({ type: 'error', text1: 'Error', text2: 'Failed to load profile data' });
            if (error.response?.status === 401) {
                handleLogout();
            }
        } finally {
            setLoading(false);
        }
    };

    const handlePickImage = async () => {
        try {
            const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
            if (status !== 'granted') {
                Toast.show({ type: 'error', text1: 'Permission Denied', text2: 'Need gallery access to upload photo' });
                return;
            }

            const result = await ImagePicker.launchImageLibraryAsync({
                mediaTypes: ImagePicker.MediaTypeOptions.Images,
                allowsEditing: true,
                aspect: [1, 1],
                quality: 0.8,
            });

            if (!result.canceled && result.assets[0]) {
                await uploadProfileImage(result.assets[0].uri);
            }
        } catch (error) {
            console.error("Error picking image:", error);
            Toast.show({ type: 'error', text1: 'Error picking image' });
        }
    };

    const uploadProfileImage = async (uri) => {
        setIsUploadingImage(true);
        try {
            let token = Platform.OS === 'web' ? localStorage.getItem('accessToken') : await SecureStore.getItemAsync('accessToken');
            const data = new FormData();
            const fileName = uri.split('/').pop();
            const match = /\.(\w+)$/.exec(fileName);
            const type = match ? `image/${match[1]}` : `image`;

            if (Platform.OS === 'web') {
                const response = await fetch(uri);
                const blob = await response.blob();
                data.append('image', blob, fileName);
            } else {
                data.append('image', { uri, name: fileName, type });
            }

            await axios.put(`${BASE_URL}/user/profile/image`, data, {
                headers: {
                    Authorization: `Bearer ${token}`,
                    'Content-Type': 'multipart/form-data',
                }
            });

            // Re-fetch profile to get updated image URL
            const profileRes = await axios.get(`${BASE_URL}/user/profile`, {
                headers: { Authorization: `Bearer ${token}` }
            });
            const newImageUrl = profileRes.data.data.profileImageUrl + "?t=" + Date.now();
            setProfile(prev => ({ ...prev, ...profileRes.data.data, profileImageUrl: newImageUrl }));

            setSuccessPopup({ visible: true, title: 'Updated Successfully', message: 'Your profile photo has been updated!' });
        } catch (error) {
            console.error("Error uploading image:", error);
            Toast.show({ type: 'error', text1: 'Failed to upload photo' });
        } finally {
            setIsUploadingImage(false);
        }
    };

    const handleUpdateProfile = async () => {
        if (!formData.firstName.trim()) {
            Toast.show({ type: 'error', text1: 'First Name is required' });
            return;
        }

        setIsSubmitting(true);
        try {
            let token = Platform.OS === 'web' ? localStorage.getItem('accessToken') : await SecureStore.getItemAsync('accessToken');
            const res = await axios.put(`${BASE_URL}/user/profile`, formData, {
                headers: { Authorization: `Bearer ${token}` }
            });

            if (res.data.success) {
                setProfile(res.data.data);
                setEditModalVisible(false);
                setSuccessPopup({ visible: true, title: 'Profile Updated', message: 'Your personal details have been saved.' });

                if (Platform.OS === 'web') {
                    localStorage.setItem('userName', res.data.data.fullName);
                } else {
                    await SecureStore.setItemAsync('userName', res.data.data.fullName);
                }
            }
        } catch (error) {
            console.error("Error updating profile:", error);
            Toast.show({ type: 'error', text1: 'Failed to update account', text2: error.response?.data?.message || 'Something went wrong' });
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleLogout = async () => {
        if (Platform.OS === 'web') {
            localStorage.removeItem('accessToken');
            localStorage.removeItem('role');
            localStorage.removeItem('userName');
        } else {
            await SecureStore.deleteItemAsync('accessToken');
            await SecureStore.deleteItemAsync('role');
            await SecureStore.deleteItemAsync('userName');
        }

        if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

        Toast.show({ type: 'success', text1: 'Logged out successfully' });
        navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
    };

    const confirmLogout = () => {
        if (Platform.OS === 'web') {
            if (window.confirm("Are you sure you want to log out?")) handleLogout();
        } else {
            Alert.alert("Logout", "Are you sure you want to log out?", [
                { text: "Cancel", style: "cancel" },
                { text: "Logout", onPress: handleLogout, style: "destructive" }
            ]);
        }
    };

    if (loading) {
        return (
            <SafeAreaView style={styles.container} edges={['top']}>
                <View style={styles.header}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                        <TouchableOpacity onPress={() => { if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); navigation.goBack(); }} style={styles.logoutButton}>
                            <Ionicons name="arrow-back" size={24} color={colors.text} />
                        </TouchableOpacity>
                        <Text style={styles.headerTitle}>My Profile</Text>
                    </View>
                    <TouchableOpacity onPress={confirmLogout} style={styles.logoutButton}>
                        <Ionicons name="log-out-outline" size={24} color={colors.danger} />
                    </TouchableOpacity>
                </View>
                <ProfileSkeleton />
            </SafeAreaView>
        );
    }

    if (!profile) return null;

    return (
        <SafeAreaView style={styles.container} edges={['top']}>
            <View style={styles.header}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                    <TouchableOpacity onPress={() => { if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); navigation.goBack(); }} style={styles.logoutButton}>
                        <Ionicons name="arrow-back" size={24} color={colors.text} />
                    </TouchableOpacity>
                    <Text style={styles.headerTitle}>My Profile</Text>
                </View>
                <TouchableOpacity onPress={confirmLogout} style={styles.logoutButton}>
                    <Ionicons name="log-out-outline" size={24} color={colors.danger} />
                </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={styles.scrollContent}>

                {/* Profile Card */}
                <MotiView
                    style={styles.profileCard}
                    from={{ opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ type: 'spring' }}
                >
                    <View style={styles.avatarContainer}>
                        {profile.profileImageUrl ? (
                            <Image source={{ uri: profile.profileImageUrl }} style={styles.avatar} />
                        ) : (
                            <View style={styles.avatarPlaceholder}>
                                <Ionicons name="person" size={40} color={colors.primary} />
                            </View>
                        )}
                        <TouchableOpacity style={styles.editAvatarBadge} onPress={handlePickImage} disabled={isUploadingImage}>
                            {isUploadingImage ? <ActivityIndicator size="small" color={colors.surface} /> : <Ionicons name="camera" size={16} color={colors.surface} />}
                        </TouchableOpacity>
                    </View>

                    <View style={styles.profileInfo}>
                        <Text style={styles.name}>{profile.fullName}</Text>
                        <Text style={styles.email}>{profile.email}</Text>
                    </View>
                </MotiView>

                {/* Statistics Grid */}
                <Text style={styles.sectionTitle}>My Activity</Text>

                {stats && (
                    <MotiView
                        style={styles.statsGrid}
                        from={{ opacity: 0, translateY: 20 }}
                        animate={{ opacity: 1, translateY: 0 }}
                        transition={{ type: 'timing', duration: 400, delay: 100 }}
                    >
                        <View style={styles.statBox}>
                            <View style={[styles.statIconBox, { backgroundColor: isDarkMode ? '#064e3b' : '#dcfce7' }]}>
                                <Ionicons name="document-text" size={18} color={isDarkMode ? '#34d399' : '#059669'} />
                            </View>
                            <View style={styles.statInfo}>
                                <Text style={styles.statValue}>{stats.totalCommunityPosts || 0}</Text>
                                <Text style={styles.statLabel}>Citizen News</Text>
                            </View>
                        </View>
                        <View style={styles.statBox}>
                            <View style={[styles.statIconBox, { backgroundColor: isDarkMode ? '#4c1d95' : '#ede9fe' }]}>
                                <Ionicons name="calendar" size={18} color={isDarkMode ? '#a78bfa' : '#7c3aed'} />
                            </View>
                            <View style={styles.statInfo}>
                                <Text style={styles.statValue}>{stats.totalEvents || 0}</Text>
                                <Text style={styles.statLabel}>Events</Text>
                            </View>
                        </View>
                        <View style={styles.statBox}>
                            <View style={[styles.statIconBox, { backgroundColor: isDarkMode ? '#1e3a8a' : '#dbeafe' }]}>
                                <Ionicons name="briefcase" size={18} color={isDarkMode ? '#60a5fa' : '#2563eb'} />
                            </View>
                            <View style={styles.statInfo}>
                                <Text style={styles.statValue}>{stats.totalJobs || 0}</Text>
                                <Text style={styles.statLabel}>Jobs</Text>
                            </View>
                        </View>
                        <View style={styles.statBox}>
                            <View style={[styles.statIconBox, { backgroundColor: isDarkMode ? '#78350f' : '#fef3c7' }]}>
                                <Ionicons name="home" size={18} color={isDarkMode ? '#fbbf24' : '#d97706'} />
                            </View>
                            <View style={styles.statInfo}>
                                <Text style={styles.statValue}>{stats.totalProperties || 0}</Text>
                                <Text style={styles.statLabel}>Properties</Text>
                            </View>
                        </View>
                        <View style={styles.statBox}>
                            <View style={[styles.statIconBox, { backgroundColor: isDarkMode ? '#831843' : '#fce7f3' }]}>
                                <Ionicons name="newspaper" size={18} color={isDarkMode ? '#f472b6' : '#db2777'} />
                            </View>
                            <View style={styles.statInfo}>
                                <Text style={styles.statValue}>{stats.totalStateNews || 0}</Text>
                                <Text style={styles.statLabel}>News</Text>
                            </View>
                        </View>
                        <View style={styles.statBox}>
                            <View style={[styles.statIconBox, { backgroundColor: isDarkMode ? '#374151' : '#f1f5f9' }]}>
                                <Ionicons name="pie-chart" size={18} color={isDarkMode ? '#cbd5e1' : '#475569'} />
                            </View>
                            <View style={styles.statInfo}>
                                <Text style={styles.statValue}>{stats.totalContent || 0}</Text>
                                <Text style={styles.statLabel}>Total</Text>
                            </View>
                        </View>
                    </MotiView>
                )}

                {/* Menu Options */}

                <View style={styles.menuContainer}>
                    <TouchableOpacity style={styles.menuItem} onPress={() => navigation.navigate('MyPosts')}>
                        <View style={[styles.menuIconBox, { backgroundColor: '#dcfce7' }]}>
                            <Ionicons name="document-text" size={20} color="#059669" />
                        </View>
                        <Text style={styles.menuText}>My Posts & Listings</Text>
                        <Ionicons name="chevron-forward" size={20} color="#9ca3af" />
                    </TouchableOpacity>

                    <TouchableOpacity style={styles.menuItem} onPress={() => navigation.navigate('History')}>
                        <View style={[styles.menuIconBox, { backgroundColor: '#ccfbf1' }]}>
                            <Ionicons name="time" size={20} color="#0d9488" />
                        </View>
                        <Text style={styles.menuText}>History</Text>
                        <Ionicons name="chevron-forward" size={20} color="#9ca3af" />
                    </TouchableOpacity>

                    <TouchableOpacity style={styles.menuItem} onPress={() => setEditModalVisible(true)}>
                        <View style={[styles.menuIconBox, { backgroundColor: '#e0e7ff' }]}>
                            <Ionicons name="settings" size={20} color="#4f46e5" />
                        </View>
                        <Text style={styles.menuText}>Account Settings</Text>
                        <Ionicons name="chevron-forward" size={20} color="#9ca3af" />
                    </TouchableOpacity>

                    <TouchableOpacity style={styles.menuItem} onPress={() => navigation.navigate('Contact')}>
                        <View style={[styles.menuIconBox, { backgroundColor: '#e0f2fe' }]}>
                            <Ionicons name="call" size={20} color="#0284c7" />
                        </View>
                        <Text style={styles.menuText}>Contact Us & About</Text>
                        <Ionicons name="chevron-forward" size={20} color="#9ca3af" />
                    </TouchableOpacity>

                    {profile?.role === 'ADMIN' && (
                        <TouchableOpacity style={styles.menuItem} onPress={() => navigation.navigate('AdminDashboard')}>
                            <View style={[styles.menuIconBox, { backgroundColor: '#fef3c7' }]}>
                                <Ionicons name="shield-checkmark" size={20} color="#d97706" />
                            </View>
                            <Text style={styles.menuText}>Admin Mode</Text>
                            {totalPending > 0 && (
                                <View style={{ backgroundColor: '#ef4444', height: 20, minWidth: 20, borderRadius: 10, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 6, marginRight: 8 }}>
                                    <Text style={{ color: '#fff', fontSize: 11, fontFamily: 'Outfit_700Bold' }}>{totalPending}</Text>
                                </View>
                            )}
                            <Ionicons name="chevron-forward" size={20} color="#9ca3af" />
                        </TouchableOpacity>
                    )}

                    <View style={styles.menuItem}>
                        <View style={[styles.menuIconBox, { backgroundColor: isDarkMode ? colors.surfaceDeeper : '#f1f5f9' }]}>
                            <Ionicons name="moon" size={20} color={isDarkMode ? '#cbd5e1' : '#475569'} />
                        </View>
                        <Text style={styles.menuText}>Dark Mode</Text>
                        <Switch
                            trackColor={{ false: '#e2e8f0', true: colors.primary }}
                            thumbColor={colors.surface}
                            value={isDarkMode}
                            onValueChange={toggleTheme}
                        />
                    </View>
                </View>

                {/* Powered By Footer */}
                <TouchableOpacity 
                    style={styles.poweredByWrapper} 
                    activeOpacity={0.7} 
                    onPress={() => Linking.openURL('https://www.ulmind.com')}
                >
                    <Image source={ULMIND_LOGO} style={styles.ulmindLogo} resizeMode="contain" />
                </TouchableOpacity>

            </ScrollView>

            <Modal
                visible={isEditModalVisible}
                transparent={true}
                animationType="slide"
                onRequestClose={() => setEditModalVisible(false)}
            >
                <View style={styles.modalOverlay}>
                    <TouchableOpacity style={styles.modalDismissArea} onPress={() => setEditModalVisible(false)} activeOpacity={1} />
                    <MotiView
                        from={{ opacity: 0, translateY: 100 }}
                        animate={{ opacity: 1, translateY: 0 }}
                        style={styles.modalContent}
                    >
                        <View style={styles.modalHeader}>
                            <Text style={styles.modalTitle}>Edit Profile</Text>
                            <TouchableOpacity onPress={() => setEditModalVisible(false)}>
                                <Ionicons name="close" size={24} color={colors.textDim} />
                            </TouchableOpacity>
                        </View>

                        <Text style={styles.inputLabel}>First Name</Text>
                        <TextInput
                            style={styles.inputField}
                            value={formData.firstName}
                            onChangeText={(text) => setFormData(prev => ({ ...prev, firstName: text }))}
                            placeholder="Enter first name"
                            placeholderTextColor={colors.textDim}
                        />

                        <Text style={styles.inputLabel}>Last Name</Text>
                        <TextInput
                            style={styles.inputField}
                            value={formData.lastName}
                            onChangeText={(text) => setFormData(prev => ({ ...prev, lastName: text }))}
                            placeholder="Enter last name"
                            placeholderTextColor={colors.textDim}
                        />

                        <TouchableOpacity
                            style={styles.saveBtn}
                            onPress={handleUpdateProfile}
                            disabled={isSubmitting}
                        >
                            {isSubmitting ? (
                                <ActivityIndicator color="#ffffff" />
                            ) : (
                                <Text style={styles.saveBtnText}>Save Changes</Text>
                            )}
                        </TouchableOpacity>
                    </MotiView>
                </View>
            </Modal>

            {/* Success Modal */}
            <Modal
                visible={successPopup.visible}
                transparent={true}
                animationType="fade"
                onRequestClose={() => setSuccessPopup({ ...successPopup, visible: false })}
            >
                <View style={styles.successModalOverlay}>
                    <MotiView
                        from={{ opacity: 0, scale: 0.9 }}
                        animate={{ opacity: 1, scale: 1 }}
                        style={styles.successModalContent}
                    >
                        <View style={styles.successIconBox}>
                            <Ionicons name="checkmark-circle" size={60} color="#10b981" />
                        </View>
                        <Text style={styles.successModalTitle}>{successPopup.title}</Text>
                        <Text style={styles.successModalMessage}>{successPopup.message}</Text>
                        <TouchableOpacity
                            style={styles.successModalBtn}
                            onPress={() => setSuccessPopup({ ...successPopup, visible: false })}
                        >
                            <Text style={styles.successModalBtnText}>Awesome</Text>
                        </TouchableOpacity>
                    </MotiView>
                </View>
            </Modal>
        </SafeAreaView>
    );
}

const getStyles = (colors, isDarkMode) => StyleSheet.create({
    loaderContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.background },
    container: { flex: 1, backgroundColor: colors.background },
    header: {
        flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
        paddingHorizontal: 20, paddingVertical: 15, backgroundColor: colors.surface,
        borderBottomWidth: 1, borderBottomColor: colors.border
    },
    headerTitle: { fontSize: 24, fontFamily: 'Outfit_700Bold', color: colors.text },
    logoutButton: { padding: 4 },
    scrollContent: { padding: 16 },

    profileCard: {
        backgroundColor: colors.surface, borderRadius: 24, padding: 20,
        flexDirection: 'row', alignItems: 'center', gap: 16,
        marginBottom: 24, elevation: 4, shadowColor: colors.shadow, shadowOffset: { width: 0, height: 2 }, shadowOpacity: isDarkMode ? 0.3 : 0.05, shadowRadius: 8,
        borderWidth: isDarkMode ? 1 : 0, borderColor: colors.border
    },
    avatarContainer: { position: 'relative' },
    avatar: { width: 80, height: 80, borderRadius: 40 },
    avatarPlaceholder: {
        width: 80, height: 80, borderRadius: 40, backgroundColor: isDarkMode ? colors.surfaceDeeper : '#d1fae5',
        alignItems: 'center', justifyContent: 'center'
    },
    editAvatarBadge: {
        position: 'absolute', bottom: -4, right: -4, backgroundColor: colors.primary,
        width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center',
        borderWidth: 2, borderColor: colors.surface
    },
    profileInfo: { flex: 1 },
    name: { fontSize: 20, fontFamily: 'Outfit_700Bold', color: colors.text, marginBottom: 4 },
    email: { fontSize: 14, fontFamily: 'Outfit_400Regular', color: colors.textDim, marginBottom: 8 },
    roleBadge: {
        alignSelf: 'flex-start', backgroundColor: colors.surfaceDeeper,
        paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20
    },
    roleText: { fontSize: 12, fontFamily: 'Outfit_600SemiBold', color: colors.text, textTransform: 'uppercase' },

    sectionTitle: { fontSize: 18, fontFamily: 'Outfit_700Bold', color: colors.text, marginBottom: 12, marginLeft: 4 },

    statsGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 14, marginBottom: 28 },
    statBox: {
        width: '48%', backgroundColor: colors.surface, paddingVertical: 14, paddingHorizontal: 12, borderRadius: 20,
        flexDirection: 'row', alignItems: 'center', gap: 12,
        elevation: 2, shadowColor: colors.shadow, shadowOffset: { width: 0, height: 2 }, shadowOpacity: isDarkMode ? 0.3 : 0.05, shadowRadius: 8,
        borderWidth: isDarkMode ? 1 : 0, borderColor: colors.border
    },
    statIconBox: {
        width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center'
    },
    statInfo: { flex: 1 },
    statValue: { fontSize: 20, fontFamily: 'Outfit_700Bold', color: colors.text, marginBottom: -2 },
    statLabel: { fontSize: 13, fontFamily: 'Outfit_500Medium', color: colors.textDim },

    menuContainer: { backgroundColor: colors.surface, borderRadius: 24, padding: 8, elevation: 2, shadowColor: colors.shadow, shadowOffset: { width: 0, height: 1 }, shadowOpacity: isDarkMode ? 0.3 : 0.05, shadowRadius: 4, borderWidth: isDarkMode ? 1 : 0, borderColor: colors.border },
    menuItem: { flexDirection: 'row', alignItems: 'center', padding: 12, gap: 12 },
    menuIconBox: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: isDarkMode ? colors.surfaceDeeper : undefined },
    menuText: { flex: 1, fontSize: 16, fontFamily: 'Outfit_500Medium', color: colors.text },

    modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
    modalDismissArea: { flex: 1 },
    modalContent: { backgroundColor: colors.surface, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 24, paddingBottom: Platform.OS === 'ios' ? 40 : 24, shadowColor: colors.shadow, shadowOffset: { width: 0, height: -10 }, shadowOpacity: isDarkMode ? 0.3 : 0.1, shadowRadius: 20, elevation: 20 },
    modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 },
    modalTitle: { fontSize: 22, fontFamily: 'Outfit_700Bold', color: colors.text },
    inputLabel: { fontSize: 14, fontFamily: 'Outfit_500Medium', color: colors.text, marginBottom: 8, marginLeft: 4 },
    inputField: { backgroundColor: isDarkMode ? colors.surfaceDeeper : '#f3f4f6', borderRadius: 16, padding: 16, fontSize: 16, fontFamily: 'Outfit_400Regular', color: colors.text, marginBottom: 20, borderWidth: 1, borderColor: isDarkMode ? colors.border : 'transparent' },
    saveBtn: { backgroundColor: colors.primary, paddingVertical: 18, borderRadius: 16, alignItems: 'center', marginTop: 10, shadowColor: colors.primary, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.2, shadowRadius: 8, elevation: 4 },
    saveBtnText: { color: '#ffffff', fontSize: 16, fontFamily: 'Outfit_600SemiBold', letterSpacing: 0.5 },

    successModalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', zIndex: 9999 },
    successModalContent: { backgroundColor: colors.surface, borderRadius: 24, padding: 32, width: '80%', maxWidth: 340, alignItems: 'center', shadowColor: colors.shadow, shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.2, shadowRadius: 20, elevation: 10 },
    successIconBox: { marginBottom: 16 },
    successModalTitle: { fontSize: 22, fontFamily: 'Outfit_700Bold', color: colors.text, marginBottom: 8, textAlign: 'center' },
    successModalMessage: { fontSize: 15, fontFamily: 'Outfit_400Regular', color: colors.textDim, textAlign: 'center', marginBottom: 24, lineHeight: 22 },
    successModalBtn: { backgroundColor: '#10b981', paddingVertical: 14, paddingHorizontal: 32, borderRadius: 16, width: '100%', alignItems: 'center' },
    successModalBtnText: { color: '#ffffff', fontSize: 16, fontFamily: 'Outfit_600SemiBold' },

    poweredByWrapper: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 30,
        opacity: 0.8,
    },
    poweredByText: {
        color: isDarkMode ? '#a7f3d0' : '#059669',
        fontWeight: '600',
        fontSize: 11,
        letterSpacing: 2,
        opacity: 0.7,
        marginRight: 2,
    },
    ulmindLogo: {
        width: 100,
        height: 25,
        opacity: 0.9,
    }
});







