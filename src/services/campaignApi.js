// Campaigns (lucky draws, contests...) — everything is driven by the backend so admins
// can launch new campaigns without an app update.
import axios from 'axios';
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';

export const API_BASE = process.env.EXPO_PUBLIC_CAMPAIGN_API || 'https://api.jharkhandbiharupdates.com/api/v1';

export const getToken = async () =>
    Platform.OS === 'web' ? localStorage.getItem('accessToken') : SecureStore.getItemAsync('accessToken');

const authHeaders = async () => {
    const token = await getToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
};

// ── live campaigns (cached briefly so header + popup + screen share one request) ──
let cache = { at: 0, data: null, promise: null };
const listeners = new Set();

export const onCampaignsChanged = (fn) => {
    listeners.add(fn);
    return () => listeners.delete(fn);
};

export async function fetchLiveCampaigns(force = false) {
    if (!force && cache.data && Date.now() - cache.at < 60_000) return cache.data;
    if (!force && cache.promise) return cache.promise;
    cache.promise = axios
        .get(`${API_BASE}/campaigns/live`, { params: { platform: 'APP' }, timeout: 15000 })
        .then((res) => {
            cache = { at: Date.now(), data: res.data?.data || [], promise: null };
            listeners.forEach((fn) => fn(cache.data));
            return cache.data;
        })
        .catch(() => {
            cache.promise = null;
            return cache.data || [];
        });
    return cache.promise;
}

export const invalidateCampaigns = () => {
    cache = { at: 0, data: null, promise: null };
    fetchLiveCampaigns(true);
};

export async function submitEntry(campaignId, answers) {
    const res = await axios.post(
        `${API_BASE}/campaigns/${campaignId}/entries`,
        { answers, platform: 'APP' },
        { headers: await authHeaders(), timeout: 20000 }
    );
    return res.data?.data;
}

// ── per-device state ──
const today = () => new Date().toISOString().slice(0, 10);

export async function shouldShowPopup(campaign) {
    if (!campaign?.showPopup) return false;
    const [seen, entered] = await Promise.all([
        AsyncStorage.getItem(`campaign_popup_${campaign.id}`),
        AsyncStorage.getItem(`campaign_entered_${campaign.id}`),
    ]);
    return !entered && seen !== today();
}

export const markPopupShown = (id) => AsyncStorage.setItem(`campaign_popup_${id}`, today());
export const markEntered = (id, entryId) => AsyncStorage.setItem(`campaign_entered_${id}`, String(entryId || 1));
export const getEnteredId = (id) => AsyncStorage.getItem(`campaign_entered_${id}`);

// ── admin ──
const admin = async (method, url, data, extra = {}) => {
    const res = await axios({ method, url: `${API_BASE}${url}`, data, headers: { ...(await authHeaders()), ...(extra.headers || {}) }, params: extra.params, timeout: 30000, responseType: extra.responseType });
    return extra.raw ? res.data : res.data?.data;
};

export const adminApi = {
    list: () => admin('get', '/campaigns'),
    get: (id) => admin('get', `/campaigns/${id}`),
    create: (body) => admin('post', '/campaigns', body),
    update: (id, body) => admin('put', `/campaigns/${id}`, body),
    remove: (id) => admin('delete', `/campaigns/${id}`),
    setEnabled: (id, value) => admin('patch', `/campaigns/${id}/enabled`, null, { params: { value } }),
    entries: (id, params) => admin('get', `/campaigns/${id}/entries`, null, { params }),
    deleteEntry: (id, entryId) => admin('delete', `/campaigns/${id}/entries/${entryId}`),
    draw: (id, body) => admin('post', `/campaigns/${id}/draws`, body),
    draws: (id) => admin('get', `/campaigns/${id}/draws`),
    exportCsv: (id, params) => admin('get', `/campaigns/${id}/entries/export`, null, { params, raw: true, responseType: 'text' }),
    async uploadPoster(asset) {
        const form = new FormData();
        const name = asset.fileName || `poster.${(asset.mimeType || 'image/jpeg').split('/')[1] || 'jpg'}`;
        if (Platform.OS === 'web') {
            const blob = asset.file || (await (await fetch(asset.uri)).blob());
            form.append('image', blob, name);
        } else {
            form.append('image', { uri: asset.uri, type: asset.mimeType || 'image/jpeg', name });
        }
        return admin('post', '/campaigns/upload-poster', form, { headers: { 'Content-Type': 'multipart/form-data' } });
    },
};

export const errorMessage = (e, fallback = 'Something went wrong. Please try again.') =>
    e?.response?.data?.message || (e?.message === 'Network Error' ? 'No internet connection' : fallback);

// ── dates: the server works in IST local time (yyyy-MM-ddTHH:mm:ss) ──
const pad = (n) => String(n).padStart(2, '0');
export const toServerDate = (d) =>
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:00`;
export const fromServerDate = (s) => {
    if (!s) return null;
    const [date, time = '00:00:00'] = String(s).split('T');
    const [y, m, d] = date.split('-').map(Number);
    const [hh, mm] = time.split(':').map(Number);
    return new Date(y, m - 1, d, hh || 0, mm || 0);
};
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const formatDay = (s) => {
    const d = typeof s === 'string' ? fromServerDate(s) : s;
    return d ? `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}` : '';
};
export const formatDateTime = (s) => {
    const d = typeof s === 'string' ? fromServerDate(s) : s;
    if (!d) return '';
    const h = d.getHours() % 12 || 12;
    return `${d.getDate()} ${MONTHS[d.getMonth()]}, ${h}:${pad(d.getMinutes())} ${d.getHours() < 12 ? 'AM' : 'PM'}`;
};
export const timeLeft = (endAt) => {
    const end = fromServerDate(endAt);
    if (!end) return '';
    const ms = end - new Date();
    if (ms <= 0) return 'Ended';
    const days = Math.floor(ms / 86400000);
    if (days >= 1) return `${days} day${days > 1 ? 's' : ''} left`;
    const hours = Math.floor(ms / 3600000);
    return hours >= 1 ? `${hours} hour${hours > 1 ? 's' : ''} left` : 'Ends soon';
};

export const DEFAULT_ACCENT = '#0F766E';
