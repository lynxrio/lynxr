// Native identity is centralized for the planned rebrand. Bundle ID changes
// affect Keychain/App Groups and should be decided before distribution.
const isRelease = process.env.LYNXR_RELEASE === '1';

module.exports = ({ config }) => {
  // Build 20 silently compiled generation off when release variables were
  // omitted. Refuse another distribution build with that configuration.
  if (isRelease) {
    const expected = {
      EXPO_PUBLIC_APP_STORE_RELEASE: '1',
      EXPO_PUBLIC_LOCAL_TEST: '0',
      EXPO_PUBLIC_POSTHOG_ENABLED: '0',
      LYNXR_DISABLE_SHARE_EXTENSION: '1',
      EXPO_PUBLIC_CREATOR_QUEUE_RELEASE: 'reviewed-v1',
      EXPO_PUBLIC_SUPABASE_URL: 'https://esakjfogplfszievvabi.supabase.co',
    };
    const invalid = Object.keys(expected).filter(key => process.env[key] !== expected[key]);
    if (!process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.startsWith('sb_publishable_'))
      invalid.push('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY');
    if (process.env.LYNXR_BUNDLE_ID && process.env.LYNXR_BUNDLE_ID !== 'io.lynxr.mobile')
      invalid.push('LYNXR_BUNDLE_ID');
    if (invalid.length) throw new Error(`Release configuration missing or invalid: ${invalid.join(', ')}. Verify the coordinated writer rollout before enabling generation.`);
  }
  const baseInfoPlist = {
    ...config.ios?.infoPlist,
    ITSAppUsesNonExemptEncryption: false,
  };
  if (!isRelease) {
    baseInfoPlist.NSLocalNetworkUsageDescription =
      'Connect to your Lynxr workspace on this network.';
    baseInfoPlist.NSAppTransportSecurity = { NSAllowsLocalNetworking: true };
  }
  return {
    ...config,
    name: process.env.LYNXR_DISPLAY_NAME || config.name,
    ios: {
      ...config.ios,
      ...(isRelease ? {appleTeamId:"G2JZAB7Q74"} : {}),
      infoPlist: baseInfoPlist,
      bundleIdentifier: process.env.LYNXR_BUNDLE_ID || config.ios.bundleIdentifier,
    },
  };
};
