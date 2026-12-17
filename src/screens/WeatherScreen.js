import React, { useState, useEffect, useCallback, useContext, useMemo } from 'react';
import {
    View, Text, StyleSheet, ScrollView, TouchableOpacity, Platform,
    RefreshControl, ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { MotiView } from 'moti';
import * as Location from 'expo-location';
import * as Haptics from 'expo-haptics';
import axios from 'axios';
import { ThemeContext } from '../context/ThemeContext';

const LottieView = Platform.OS !== 'web' ? require('lottie-react-native').default : null;

const WEATHER_API_KEY = '08e6542c3ce14ae39f1174408252212';
const CACHE_MS = 10 * 60 * 1000;
let _cache = null; // { data, at } — survives re-opening the screen

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const AQI = [
    null,
    { label: 'Good', color: '#22C55E' },
    { label: 'Moderate', color: '#EAB308' },
    { label: 'Unhealthy for sensitive groups', color: '#F97316' },
    { label: 'Unhealthy', color: '#EF4444' },
    { label: 'Very unhealthy', color: '#A855F7' },
    { label: 'Hazardous', color: '#7F1D1D' },
];

// Open-Meteo WMO weather code → readable condition
const wmoText = (code) => {
    if (code === 0) return 'Clear';
    if (code === 1) return 'Mainly clear';
    if (code === 2) return 'Partly cloudy';
    if (code === 3) return 'Overcast';
    if (code === 45 || code === 48) return 'Fog';
    if (code >= 51 && code <= 57) return 'Drizzle';
    if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return 'Rain';
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'Snow';
    if (code >= 95) return 'Thunderstorm';
    return 'Partly cloudy';
};

const iconFor = (cond = '', isDay = true) => {
    const t = cond.toLowerCase();
    if (t.includes('thunder') || t.includes('storm')) return { name: 'thunderstorm', color: '#FACC15' };
    if (t.includes('rain') || t.includes('drizzle') || t.includes('shower')) return { name: 'rainy', color: '#60A5FA' };
    if (t.includes('snow') || t.includes('sleet') || t.includes('ice')) return { name: 'snow', color: '#7DD3FC' };
    if (t.includes('fog') || t.includes('mist') || t.includes('haze') || t.includes('smoke')) return { name: 'cloud', color: '#9CA3AF' };
    if (t.includes('partly')) return isDay ? { name: 'partly-sunny', color: '#FBBF24' } : { name: 'cloudy-night', color: '#A5B4FC' };
    if (t.includes('overcast') || t.includes('cloud')) return { name: 'cloud', color: '#94A3B8' };
    if (t.includes('clear') || t.includes('sunny')) return isDay ? { name: 'sunny', color: '#FBBF24' } : { name: 'moon', color: '#C7D2FE' };
    return isDay ? { name: 'partly-sunny', color: '#FBBF24' } : { name: 'cloudy-night', color: '#A5B4FC' };
};

const lottieFor = (cond = '', isDay = true) => {
    const t = cond.toLowerCase();
    if (t.includes('thunder') || t.includes('storm')) return require('../../assets/lottie/weather/thunderstorm.json');
    if (t.includes('rain') || t.includes('drizzle') || t.includes('shower'))
        return isDay ? require('../../assets/lottie/weather/rainy.json') : require('../../assets/lottie/weather/night_rain.json');
    if (t.includes('partly'))
        return isDay ? require('../../assets/lottie/weather/partly_cloudy.json') : require('../../assets/lottie/weather/partly_cloudy_night.json');
    if (t.includes('cloud') || t.includes('overcast') || t.includes('fog') || t.includes('mist') || t.includes('haze'))
        return isDay ? require('../../assets/lottie/weather/cloudy.json') : require('../../assets/lottie/weather/partly_cloudy_night.json');
    if (t.includes('clear') || t.includes('sunny'))
        return isDay ? require('../../assets/lottie/weather/sunny.json') : require('../../assets/lottie/weather/night.json');
    return isDay ? require('../../assets/lottie/weather/partly_cloudy.json') : require('../../assets/lottie/weather/partly_cloudy_night.json');
};

const gradientFor = (cond = '', isDay = true) => {
    const t = cond.toLowerCase();
    if (!isDay) return ['#0B1A24', '#16332E', '#204C42'];
    if (t.includes('rain') || t.includes('storm') || t.includes('drizzle') || t.includes('thunder')) return ['#24414D', '#275C53', '#1B463F'];
    return ['#2F7D67', '#275C53', '#1B463F'];
};

const uvLevel = (uv) => (uv <= 2 ? 'Low' : uv <= 5 ? 'Moderate' : uv <= 7 ? 'High' : uv <= 10 ? 'Very high' : 'Extreme');

const hourLabel = (timeStr) => { // "2026-12-17 15:00" (location-local)
    const h = parseInt(timeStr.split(' ')[1], 10);
    return `${h % 12 || 12} ${h >= 12 ? 'PM' : 'AM'}`;
};

const dayLabel = (dateStr, i) => {
    if (i === 0) return 'Today';
    if (i === 1) return 'Tomorrow';
    const [y, m, d] = dateStr.split('-').map(Number);
    return DAYS[new Date(y, m - 1, d).getDay()];
};

const toMinutes = (s) => { // "06:23 AM"
    const m = /(\d{1,2}):(\d{2})\s*(AM|PM)/i.exec(s || '');
    if (!m) return null;
    let h = parseInt(m[1], 10) % 12;
    if (m[3].toUpperCase() === 'PM') h += 12;
    return h * 60 + parseInt(m[2], 10);
};

const fmtTime = (date) => {
    let h = date.getHours();
    const min = date.getMinutes();
    const ap = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return `${h}:${min < 10 ? '0' + min : min} ${ap}`;
};

const getCoords = async () => {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') throw new Error('PERMISSION');
    let loc = await Location.getLastKnownPositionAsync();
    if (!loc) {
        loc = await Promise.race([
            Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
            new Promise((_, rej) => setTimeout(() => rej(new Error('TIMEOUT')), 8000)),
        ]);
    }
    return loc.coords;
};

const buildModel = (w, om) => {
    const cur = w.current;
    const nowEpoch = Date.now() / 1000;

    const hourly = w.forecast.forecastday
        .flatMap((d) => d.hour)
        .filter((h) => h.time_epoch >= nowEpoch - 3600)
        .slice(0, 24)
        .map((h, i) => ({
            key: String(h.time_epoch),
            label: i === 0 ? 'Now' : hourLabel(h.time),
            temp: Math.round(h.temp_c),
            cond: h.condition?.text,
            isDay: h.is_day === 1,
            rain: h.chance_of_rain,
        }));

    // 7-day from Open-Meteo; fall back to WeatherAPI's 3 days if it fails
    let daily;
    const od = om?.daily;
    if (od?.time?.length) {
        daily = od.time.map((t, i) => ({
            key: t,
            label: dayLabel(t, i),
            min: Math.round(od.temperature_2m_min[i]),
            max: Math.round(od.temperature_2m_max[i]),
            cond: wmoText(od.weather_code[i]),
            rain: od.precipitation_probability_max ? od.precipitation_probability_max[i] : null,
        }));
    } else {
        daily = w.forecast.forecastday.map((fd, i) => ({
            key: fd.date,
            label: dayLabel(fd.date, i),
            min: Math.round(fd.day.mintemp_c),
            max: Math.round(fd.day.maxtemp_c),
            cond: fd.day.condition?.text,
            rain: fd.day.daily_chance_of_rain,
        }));
    }

    const astro = w.forecast.forecastday[0]?.astro || {};
    const lt = (w.location.localtime || '').split(' ')[1];
    const localMin = lt ? Number(lt.split(':')[0]) * 60 + Number(lt.split(':')[1]) : null;
    const aqiIdx = cur.air_quality?.['us-epa-index'];

    return {
        place: [w.location.name, w.location.region].filter(Boolean).join(', '),
        temp: Math.round(cur.temp_c),
        cond: cur.condition?.text || '',
        isDay: cur.is_day === 1,
        feels: Math.round(cur.feelslike_c),
        humidity: cur.humidity,
        dew: cur.dewpoint_c != null ? Math.round(cur.dewpoint_c) : null,
        wind: Math.round(cur.wind_kph),
        windDir: cur.wind_dir,
        gust: cur.gust_kph != null ? Math.round(cur.gust_kph) : null,
        uv: cur.uv ?? 0,
        pressure: Math.round(cur.pressure_mb),
        vis: cur.vis_km,
        sunrise: astro.sunrise,
        sunset: astro.sunset,
        localMin,
        aqi: aqiIdx ? { idx: aqiIdx, pm25: cur.air_quality?.pm2_5 != null ? Math.round(cur.air_quality.pm2_5) : null } : null,
        hourly,
        daily,
    };
};

const enter = (delay) => ({
    from: { opacity: 0, translateY: 18 },
    animate: { opacity: 1, translateY: 0 },
    transition: { type: 'timing', duration: 450, delay },
});

export default function WeatherScreen({ navigation }) {
    const { isDarkMode, colors } = useContext(ThemeContext);
    const styles = useMemo(() => makeStyles(colors, isDarkMode), [colors, isDarkMode]);

    const [data, setData] = useState(_cache?.data || null);
    const [updatedAt, setUpdatedAt] = useState(_cache ? new Date(_cache.at) : null);
    const [loading, setLoading] = useState(!_cache);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState(null);

    const load = useCallback(async (force = false) => {
        if (!force && _cache && Date.now() - _cache.at < CACHE_MS) return;
        try {
            setError(null);
            const { latitude, longitude } = await getCoords();
            const [wa, om] = await Promise.allSettled([
                axios.get('https://api.weatherapi.com/v1/forecast.json', {
                    params: { key: WEATHER_API_KEY, q: `${latitude},${longitude}`, days: 3, aqi: 'yes', alerts: 'no' },
                    timeout: 15000,
                }),
                axios.get('https://api.open-meteo.com/v1/forecast', {
                    params: {
                        latitude, longitude, forecast_days: 7, timezone: 'auto',
                        daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
                    },
                    timeout: 15000,
                }),
            ]);
            if (wa.status !== 'fulfilled') throw wa.reason;
            const model = buildModel(wa.value.data, om.status === 'fulfilled' ? om.value.data : null);
            _cache = { data: model, at: Date.now() };
            setData(model);
            setUpdatedAt(new Date());
        } catch (e) {
            setError(e?.message === 'PERMISSION' ? 'permission' : 'network');
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, []);

    useEffect(() => { load(false); }, [load]);

    const tap = () => { if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); };
    const goBack = () => { tap(); navigation.goBack(); };
    const onRefresh = () => { tap(); setRefreshing(true); load(true); };
    const retry = () => { tap(); setLoading(true); load(true); };

    const week = useMemo(() => {
        if (!data?.daily?.length) return null;
        const lo = Math.min(...data.daily.map((d) => d.min));
        const hi = Math.max(...data.daily.map((d) => d.max));
        return { lo, span: Math.max(hi - lo, 1) };
    }, [data]);

    const BackOnly = () => (
        <View style={styles.headerRow}>
            <TouchableOpacity onPress={goBack} style={styles.iconBtn} activeOpacity={0.8}>
                <Ionicons name="arrow-back" size={22} color="#fff" />
            </TouchableOpacity>
        </View>
    );

    // ── Loading (first open, nothing cached) ──
    if (loading && !data) {
        return (
            <LinearGradient colors={gradientFor('', true)} style={styles.fill}>
                <StatusBar style="light" />
                <SafeAreaView style={styles.fill} edges={['top']}>
                    <BackOnly />
                    <View style={styles.centerBox}>
                        <ActivityIndicator size="large" color="#fff" />
                        <Text style={styles.centerText}>Fetching your forecast…</Text>
                    </View>
                </SafeAreaView>
            </LinearGradient>
        );
    }

    // ── Error / permission (nothing to show) ──
    if (!data) {
        const perm = error === 'permission';
        return (
            <LinearGradient colors={gradientFor('', true)} style={styles.fill}>
                <StatusBar style="light" />
                <SafeAreaView style={styles.fill} edges={['top']}>
                    <BackOnly />
                    <View style={styles.centerBox}>
                        <View style={styles.errorIcon}>
                            <Ionicons name={perm ? 'location-outline' : 'cloud-offline-outline'} size={34} color="#fff" />
                        </View>
                        <Text style={styles.errorTitle}>{perm ? 'Location access needed' : "Couldn't load weather"}</Text>
                        <Text style={styles.errorSub}>
                            {perm ? 'Allow location so we can show the forecast for your area.' : 'Check your internet connection and try again.'}
                        </Text>
                        <TouchableOpacity style={styles.retryBtn} onPress={retry} activeOpacity={0.85}>
                            <Ionicons name="refresh" size={16} color="#1B463F" />
                            <Text style={styles.retryText}>Try again</Text>
                        </TouchableOpacity>
                    </View>
                </SafeAreaView>
            </LinearGradient>
        );
    }

    const today = data.daily[0];
    const heroIcon = iconFor(data.cond, data.isDay);
    const rise = toMinutes(data.sunrise);
    const set = toMinutes(data.sunset);
    const hasSun = rise != null && set != null && set > rise && data.localMin != null;
    const sunProgress = hasSun ? Math.min(1, Math.max(0, (data.localMin - rise) / (set - rise))) : 0;
    const sunUp = hasSun && data.localMin >= rise && data.localMin <= set;
    const aqiInfo = data.aqi ? AQI[data.aqi.idx] : null;

    const title = (icon, text) => (
        <View style={styles.sectionTitleRow}>
            <Ionicons name={icon} size={14} color={colors.textDim} />
            <Text style={styles.sectionTitle}>{text}</Text>
        </View>
    );

    const tile = ({ icon, label, value, unit, sub }) => (
        <View key={label} style={styles.tile}>
            <View style={styles.tileHead}>
                <Ionicons name={icon} size={14} color={colors.textDim} />
                <Text style={styles.tileLabel}>{label}</Text>
            </View>
            <View style={styles.tileValueRow}>
                <Text style={styles.tileValue}>{value}</Text>
                {unit ? <Text style={styles.tileUnit}>{unit}</Text> : null}
            </View>
            {sub ? <Text style={styles.tileSub} numberOfLines={2}>{sub}</Text> : null}
        </View>
    );

    return (
        <View style={styles.root}>
            <StatusBar style="light" />
            <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{ paddingBottom: 40 }}
                refreshControl={
                    <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} colors={[colors.primary]} />
                }
            >
                {/* ── Hero ── */}
                <LinearGradient colors={gradientFor(data.cond, data.isDay)} style={styles.hero}>
                    <SafeAreaView edges={['top']}>
                        <View style={styles.headerRow}>
                            <TouchableOpacity onPress={goBack} style={styles.iconBtn} activeOpacity={0.8}>
                                <Ionicons name="arrow-back" size={22} color="#fff" />
                            </TouchableOpacity>
                            <View style={styles.headerCenter}>
                                <View style={styles.placeRow}>
                                    <Ionicons name="location" size={14} color="#A7F3D0" />
                                    <Text style={styles.place} numberOfLines={1}>{data.place}</Text>
                                </View>
                                {updatedAt ? <Text style={styles.updated}>Updated {fmtTime(updatedAt)}</Text> : null}
                            </View>
                            <TouchableOpacity onPress={onRefresh} style={styles.iconBtn} activeOpacity={0.8}>
                                <Ionicons name="refresh" size={20} color="#fff" />
                            </TouchableOpacity>
                        </View>

                        <MotiView {...enter(0)} style={styles.heroBody}>
                            {LottieView ? (
                                <LottieView source={lottieFor(data.cond, data.isDay)} autoPlay loop style={styles.heroLottie} />
                            ) : (
                                <Ionicons name={heroIcon.name} size={110} color={heroIcon.color} style={{ marginVertical: 16 }} />
                            )}
                            <Text style={styles.heroTemp}>{data.temp}°</Text>
                            <Text style={styles.heroCond}>{data.cond}</Text>
                            <Text style={styles.heroMeta}>
                                Feels like {data.feels}°{today ? `   ·   H:${today.max}°  L:${today.min}°` : ''}
                            </Text>
                        </MotiView>
                    </SafeAreaView>
                </LinearGradient>

                {/* ── Hourly ── */}
                {data.hourly.length > 0 && (
                    <MotiView {...enter(120)} style={styles.card}>
                        {title('time-outline', 'Hourly forecast')}
                        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                            {data.hourly.map((h, i) => {
                                const ic = iconFor(h.cond, h.isDay);
                                const active = i === 0;
                                return (
                                    <View key={h.key} style={[styles.hourChip, active && styles.hourChipActive]}>
                                        <Text style={[styles.hourLabel, active && styles.onActive]}>{h.label}</Text>
                                        <Ionicons name={ic.name} size={24} color={active ? '#fff' : ic.color} style={{ marginVertical: 8 }} />
                                        <Text style={[styles.hourTemp, active && styles.onActive]}>{h.temp}°</Text>
                                        <Text style={[styles.hourRain, active && { color: '#D1FAE5' }]}>{h.rain >= 20 ? `${h.rain}%` : ' '}</Text>
                                    </View>
                                );
                            })}
                        </ScrollView>
                    </MotiView>
                )}

                {/* ── Daily (7-day) ── */}
                {week && (
                    <MotiView {...enter(220)} style={styles.card}>
                        {title('calendar-outline', `${data.daily.length}-day forecast`)}
                        {data.daily.map((d, i) => {
                            const ic = iconFor(d.cond, true);
                            const left = Math.min(((d.min - week.lo) / week.span) * 100, 94);
                            const width = Math.min(Math.max(((d.max - d.min) / week.span) * 100, 6), 100 - left);
                            const dot = i === 0 ? Math.min(100, Math.max(0, ((data.temp - week.lo) / week.span) * 100)) : null;
                            return (
                                <View key={d.key} style={[styles.dayRow, i > 0 && styles.dayDivider]}>
                                    <Text style={[styles.dayLabel, i === 0 && { color: colors.primary }]}>{d.label}</Text>
                                    <View style={styles.dayIconCol}>
                                        <Ionicons name={ic.name} size={22} color={ic.color} />
                                        {d.rain != null && d.rain >= 20 ? <Text style={styles.dayRain}>{d.rain}%</Text> : null}
                                    </View>
                                    <Text style={styles.dayMin}>{d.min}°</Text>
                                    <View style={styles.barTrack}>
                                        <LinearGradient
                                            colors={['#34D399', '#FBBF24', '#F97316']}
                                            start={{ x: 0, y: 0 }}
                                            end={{ x: 1, y: 0 }}
                                            style={[styles.barFill, { left: `${left}%`, width: `${width}%` }]}
                                        />
                                        {dot != null ? <View style={[styles.barDot, { left: `${dot}%` }]} /> : null}
                                    </View>
                                    <Text style={styles.dayMax}>{d.max}°</Text>
                                </View>
                            );
                        })}
                    </MotiView>
                )}

                {/* ── Details ── */}
                <MotiView {...enter(320)} style={styles.gridWrap}>
                    {tile({
                        icon: 'thermometer-outline', label: 'Feels like', value: `${data.feels}°`,
                        sub: data.feels > data.temp ? 'Feels warmer than actual' : data.feels < data.temp ? 'Feels cooler than actual' : 'Same as actual',
                    })}
                    {tile({ icon: 'water-outline', label: 'Humidity', value: `${data.humidity}%`, sub: data.dew != null ? `Dew point ${data.dew}°` : null })}
                    {tile({
                        icon: 'navigate-outline', label: 'Wind', value: `${data.wind}`, unit: 'km/h',
                        sub: `${data.windDir || ''}${data.gust != null ? `  ·  Gusts ${data.gust}` : ''}`,
                    })}
                    {tile({ icon: 'sunny-outline', label: 'UV index', value: `${data.uv}`, sub: uvLevel(data.uv) })}
                    {tile({
                        icon: 'speedometer-outline', label: 'Pressure', value: `${data.pressure}`, unit: 'hPa',
                        sub: data.pressure >= 1013 ? 'Higher than average' : 'Lower than average',
                    })}
                    {tile({
                        icon: 'eye-outline', label: 'Visibility', value: `${data.vis}`, unit: 'km',
                        sub: data.vis >= 10 ? 'Clear view' : data.vis >= 4 ? 'Moderate' : 'Poor',
                    })}
                </MotiView>

                {/* ── Sunrise & sunset ── */}
                {hasSun && (
                    <MotiView {...enter(400)} style={[styles.card, { marginTop: 4 }]}>
                        {title('partly-sunny-outline', 'Sunrise & sunset')}
                        <View style={styles.sunTrack}>
                            <LinearGradient
                                colors={['#FDE68A', '#F59E0B']}
                                start={{ x: 0, y: 0 }}
                                end={{ x: 1, y: 0 }}
                                style={[styles.sunFill, { width: `${sunProgress * 100}%` }]}
                            />
                            {sunUp ? (
                                <View style={[styles.sunDot, { left: `${sunProgress * 100}%` }]}>
                                    <Ionicons name="sunny" size={13} color="#F59E0B" />
                                </View>
                            ) : null}
                        </View>
                        <View style={styles.sunRow}>
                            <View>
                                <Text style={styles.sunLabel}>Sunrise</Text>
                                <Text style={styles.sunTime}>{data.sunrise}</Text>
                            </View>
                            <View style={{ alignItems: 'flex-end' }}>
                                <Text style={styles.sunLabel}>Sunset</Text>
                                <Text style={styles.sunTime}>{data.sunset}</Text>
                            </View>
                        </View>
                    </MotiView>
                )}

                {/* ── Air quality ── */}
                {aqiInfo && (
                    <MotiView {...enter(460)} style={styles.card}>
                        {title('leaf-outline', 'Air quality')}
                        <View style={styles.aqiRow}>
                            <View style={[styles.aqiBadge, { backgroundColor: aqiInfo.color }]}>
                                <Text style={styles.aqiBadgeText}>{data.aqi.idx}</Text>
                            </View>
                            <View style={{ flex: 1 }}>
                                <Text style={styles.aqiLabel}>{aqiInfo.label}</Text>
                                {data.aqi.pm25 != null ? <Text style={styles.aqiSub}>PM2.5 · {data.aqi.pm25} µg/m³</Text> : null}
                            </View>
                        </View>
                        <View style={styles.aqiScale}>
                            {AQI.slice(1).map((a, i) => (
                                <View key={a.label} style={[styles.aqiSeg, { backgroundColor: a.color, opacity: i + 1 === data.aqi.idx ? 1 : 0.25 }]} />
                            ))}
                        </View>
                    </MotiView>
                )}

                <Text style={styles.footer}>Weather data · WeatherAPI.com & Open-Meteo</Text>
            </ScrollView>
        </View>
    );
}

const shadow = Platform.select({
    ios: { shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } },
    android: { elevation: 1 },
    default: {},
});

const makeStyles = (colors, isDarkMode) => StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.background },
    fill: { flex: 1 },

    hero: { paddingBottom: 30, borderBottomLeftRadius: 32, borderBottomRightRadius: 32 },
    headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 8 },
    iconBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center' },
    headerCenter: { flex: 1, alignItems: 'center', paddingHorizontal: 10 },
    placeRow: { flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: '100%' },
    place: { color: '#fff', fontSize: 16, fontFamily: 'Outfit_700Bold', flexShrink: 1 },
    updated: { color: 'rgba(255,255,255,0.7)', fontSize: 12, fontFamily: 'Outfit_500Medium', marginTop: 2 },
    heroBody: { alignItems: 'center', paddingTop: 4 },
    heroLottie: { width: 170, height: 170 },
    heroTemp: { color: '#fff', fontSize: 84, fontFamily: 'Outfit_600SemiBold', letterSpacing: -3, lineHeight: 92, marginTop: -6 },
    heroCond: { color: '#fff', fontSize: 20, fontFamily: 'Outfit_600SemiBold', marginTop: 2, textTransform: 'capitalize' },
    heroMeta: { color: 'rgba(255,255,255,0.8)', fontSize: 14, fontFamily: 'Outfit_500Medium', marginTop: 6 },

    card: {
        backgroundColor: colors.surface, marginHorizontal: 16, marginTop: 16, borderRadius: 22,
        padding: 16, borderWidth: 1, borderColor: colors.border, ...shadow,
    },
    sectionTitleRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 12, gap: 6 },
    sectionTitle: { color: colors.textDim, fontSize: 12, fontFamily: 'Outfit_600SemiBold', letterSpacing: 0.8, textTransform: 'uppercase' },

    hourChip: { width: 64, alignItems: 'center', paddingVertical: 12, borderRadius: 18, marginRight: 8, backgroundColor: colors.surfaceDeeper },
    hourChipActive: { backgroundColor: colors.primary },
    hourLabel: { color: colors.textDim, fontSize: 12, fontFamily: 'Outfit_600SemiBold' },
    hourTemp: { color: colors.text, fontSize: 16, fontFamily: 'Outfit_700Bold' },
    hourRain: { color: '#3B82F6', fontSize: 11, fontFamily: 'Outfit_600SemiBold', marginTop: 2 },
    onActive: { color: '#fff' },

    dayRow: { flexDirection: 'row', alignItems: 'center', height: 54 },
    dayDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: isDarkMode ? '#2E2E2E' : '#E5E7EB' },
    dayLabel: { width: 84, color: colors.text, fontSize: 15, fontFamily: 'Outfit_600SemiBold' },
    dayIconCol: { width: 44, alignItems: 'center' },
    dayRain: { color: '#3B82F6', fontSize: 10, fontFamily: 'Outfit_600SemiBold', marginTop: 1 },
    dayMin: { width: 36, textAlign: 'right', color: colors.textDim, fontSize: 15, fontFamily: 'Outfit_500Medium' },
    barTrack: {
        flex: 1, height: 6, borderRadius: 3, marginHorizontal: 10,
        backgroundColor: isDarkMode ? '#2C2C2C' : '#EEF2F7', justifyContent: 'center',
    },
    barFill: { position: 'absolute', top: 0, bottom: 0, borderRadius: 3 },
    barDot: {
        position: 'absolute', width: 12, height: 12, borderRadius: 6, marginLeft: -6,
        backgroundColor: '#fff', borderWidth: 2, borderColor: colors.primary,
    },
    dayMax: { width: 36, textAlign: 'right', color: colors.text, fontSize: 15, fontFamily: 'Outfit_700Bold' },

    gridWrap: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', paddingHorizontal: 16, marginTop: 16 },
    tile: {
        width: '48%', backgroundColor: colors.surface, borderRadius: 20, padding: 14, marginBottom: 12,
        borderWidth: 1, borderColor: colors.border, minHeight: 112, ...shadow,
    },
    tileHead: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 8 },
    tileLabel: { color: colors.textDim, fontSize: 11, fontFamily: 'Outfit_600SemiBold', letterSpacing: 0.6, textTransform: 'uppercase' },
    tileValueRow: { flexDirection: 'row', alignItems: 'flex-end' },
    tileValue: { color: colors.text, fontSize: 28, fontFamily: 'Outfit_700Bold', letterSpacing: -0.5 },
    tileUnit: { color: colors.textDim, fontSize: 13, fontFamily: 'Outfit_600SemiBold', marginLeft: 4, marginBottom: 5 },
    tileSub: { color: colors.textDim, fontSize: 12, fontFamily: 'Outfit_500Medium', marginTop: 6 },

    sunTrack: {
        height: 8, borderRadius: 4, marginTop: 8, marginBottom: 16, justifyContent: 'center',
        backgroundColor: isDarkMode ? '#2C2C2C' : '#FEF3C7',
    },
    sunFill: { position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: 4 },
    sunDot: {
        position: 'absolute', width: 24, height: 24, borderRadius: 12, marginLeft: -12,
        backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#F59E0B',
    },
    sunRow: { flexDirection: 'row', justifyContent: 'space-between' },
    sunLabel: { color: colors.textDim, fontSize: 12, fontFamily: 'Outfit_500Medium' },
    sunTime: { color: colors.text, fontSize: 18, fontFamily: 'Outfit_700Bold', marginTop: 2 },

    aqiRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    aqiBadge: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
    aqiBadgeText: { color: '#fff', fontSize: 20, fontFamily: 'Outfit_700Bold' },
    aqiLabel: { color: colors.text, fontSize: 16, fontFamily: 'Outfit_700Bold' },
    aqiSub: { color: colors.textDim, fontSize: 12, fontFamily: 'Outfit_500Medium', marginTop: 2 },
    aqiScale: { flexDirection: 'row', gap: 4, marginTop: 14 },
    aqiSeg: { flex: 1, height: 6, borderRadius: 3 },

    footer: { textAlign: 'center', color: colors.textDim, fontSize: 11, fontFamily: 'Outfit_400Regular', marginTop: 16, opacity: 0.8 },

    centerBox: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 },
    centerText: { color: 'rgba(255,255,255,0.85)', fontSize: 15, fontFamily: 'Outfit_500Medium', marginTop: 14 },
    errorIcon: {
        width: 72, height: 72, borderRadius: 36, backgroundColor: 'rgba(255,255,255,0.14)',
        alignItems: 'center', justifyContent: 'center', marginBottom: 16,
    },
    errorTitle: { color: '#fff', fontSize: 20, fontFamily: 'Outfit_700Bold', textAlign: 'center' },
    errorSub: { color: 'rgba(255,255,255,0.78)', fontSize: 14, fontFamily: 'Outfit_500Medium', textAlign: 'center', marginTop: 6, lineHeight: 20 },
    retryBtn: {
        flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#fff',
        paddingHorizontal: 20, paddingVertical: 12, borderRadius: 24, marginTop: 22,
    },
    retryText: { color: '#1B463F', fontSize: 15, fontFamily: 'Outfit_700Bold' },
});
