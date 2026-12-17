// Web-only stub for react-native-google-mobile-ads (a native-only SDK).
// metro.config.js swaps this in for web builds so the app can run in a browser; ads simply don't render.
const noop = () => {};
const fakeAd = () => ({
    load: noop,
    show: () => Promise.resolve(),
    addAdEventListener: () => noop,
    removeAllListeners: noop,
    loaded: false,
});

const mobileAds = () => ({
    initialize: () => Promise.resolve([]),
    setRequestConfiguration: () => Promise.resolve(),
    openAdInspector: () => Promise.resolve(),
});
export default mobileAds;

export const BannerAd = () => null;
export const GAMBannerAd = () => null;
export const BannerAdSize = {
    BANNER: 'BANNER', LARGE_BANNER: 'LARGE_BANNER', MEDIUM_RECTANGLE: 'MEDIUM_RECTANGLE',
    FULL_BANNER: 'FULL_BANNER', LEADERBOARD: 'LEADERBOARD', WIDE_SKYSCRAPER: 'WIDE_SKYSCRAPER',
    ANCHORED_ADAPTIVE_BANNER: 'ANCHORED_ADAPTIVE_BANNER', INLINE_ADAPTIVE_BANNER: 'INLINE_ADAPTIVE_BANNER',
};
export const AdEventType = { LOADED: 'loaded', ERROR: 'error', OPENED: 'opened', CLICKED: 'clicked', CLOSED: 'closed', PAID: 'paid' };
export const RewardedAdEventType = { LOADED: 'rewarded_loaded', EARNED_REWARD: 'rewarded_earned_reward' };
export const InterstitialAd = { createForAdRequest: fakeAd };
export const AppOpenAd = { createForAdRequest: fakeAd };
export const RewardedAd = { createForAdRequest: fakeAd };
export const RewardedInterstitialAd = { createForAdRequest: fakeAd };
export const TestIds = { BANNER: '', INTERSTITIAL: '', APP_OPEN: '', REWARDED: '' };
export const MaxAdContentRating = { G: 'G', PG: 'PG', T: 'T', MA: 'MA' };
