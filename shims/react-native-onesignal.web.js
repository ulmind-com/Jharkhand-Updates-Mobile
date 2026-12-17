// Web-only stub for react-native-onesignal (a native-only SDK).
// metro.config.js swaps this in for web builds; push notifications are simply disabled in the browser.
const noop = () => {};

export const LogLevel = { None: 0, Fatal: 1, Error: 2, Warn: 3, Info: 4, Debug: 5, Verbose: 6 };

export const OneSignal = {
    initialize: noop,
    login: noop,
    logout: noop,
    Debug: { setLogLevel: noop, setAlertLevel: noop },
    Notifications: {
        addEventListener: noop,
        removeEventListener: noop,
        requestPermission: () => Promise.resolve(false),
        getPermissionAsync: () => Promise.resolve(false),
        hasPermission: () => false,
        clearAll: noop,
    },
    User: {
        addTag: noop,
        addTags: noop,
        removeTag: noop,
        pushSubscription: {
            getId: () => null,
            getIdAsync: () => Promise.resolve(null),
            getOptedIn: () => false,
            getOptedInAsync: () => Promise.resolve(false),
            optIn: noop,
            optOut: noop,
            addEventListener: noop,
            removeEventListener: noop,
        },
    },
};

export default OneSignal;
