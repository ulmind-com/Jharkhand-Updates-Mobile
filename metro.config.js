const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Native-only packages replaced with no-op stubs when bundling for web.
const WEB_STUBS = {
    'react-native-google-mobile-ads': path.resolve(__dirname, 'shims/react-native-google-mobile-ads.web.js'),
    'react-native-onesignal': path.resolve(__dirname, 'shims/react-native-onesignal.web.js'),
};

const upstreamResolve = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
    if (platform === 'web' && WEB_STUBS[moduleName]) {
        return { type: 'sourceFile', filePath: WEB_STUBS[moduleName] };
    }
    return upstreamResolve
        ? upstreamResolve(context, moduleName, platform)
        : context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
