// Native identity is centralized for the planned rebrand. Bundle ID changes
// affect Keychain/App Groups and should be decided before distribution.
const isRelease = process.env.LYNXR_RELEASE === '1';

module.exports = ({ config }) => {
  // Build 20 silently compiled generation off when release variables were
  // omitted. Refuse another distribution build with that configuration.
  if (isRelease) {
    const expected = {
      EXPO_PUBLIC_APP_STORE_RELEASE: '1',
      EXPO_PUBLIC_LYNXR_DESIGN_PREVIEW: '0',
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
  // Internal design builds have their own number. Keep production settings intact.
  const preview = process.env.EXPO_PUBLIC_LYNXR_DESIGN_PREVIEW === '1';
  const build = process.env.LYNXR_PREVIEW_BUILD_NUMBER;
  if (preview && isRelease) {
    if (!/^[1-9]\d{0,3}$/.test(build || '') || Number(build) < 24)
      throw new Error('Set LYNXR_PREVIEW_BUILD_NUMBER to an unused build number (24 or higher).');
    if (process.env.EAS_BUILD_PROFILE && process.env.EAS_BUILD_PROFILE !== 'testflight-design')
      throw new Error('The design preview requires the testflight-design profile.');
  }
  if (isRelease && !preview && !/^[1-9]\d{0,3}$/.test(process.env.LYNXR_BUILD_NUMBER || ''))
    throw new Error('Set LYNXR_BUILD_NUMBER to the verified unused App Store Connect build.');
  const baseInfoPlist = {
    ...config.ios?.infoPlist,
    ITSAppUsesNonExemptEncryption: false,
  };
  if (isRelease) baseInfoPlist.NSAppTransportSecurity = {NSAllowsArbitraryLoads: false, NSAllowsLocalNetworking: false};
  if (!isRelease) {
    baseInfoPlist.NSLocalNetworkUsageDescription =
      'Connect to your Lynxr workspace on this network.';
    baseInfoPlist.NSAppTransportSecurity = { NSAllowsLocalNetworking: true };
  }
  return {
    ...config,
    // Apple closed the approved 1.0 train. Internal previews use its next patch
    // version; leave the existing production configuration unchanged.
    ...(isRelease ? {version: '1.0.1'} : {}),
    ...(preview ? {userInterfaceStyle: 'light'} : {}),
    name: process.env.LYNXR_DISPLAY_NAME || config.name,
    plugins: [...(config.plugins || []), "expo-apple-authentication"],
    ios: {
      usesAppleSignIn: true,
      ...config.ios,
      ...(isRelease ? {buildNumber: preview ? build : process.env.LYNXR_BUILD_NUMBER} : {}),
      ...(isRelease ? {appleTeamId:"G2JZAB7Q74"} : {}),
      infoPlist: baseInfoPlist,
      bundleIdentifier: process.env.LYNXR_BUNDLE_ID || config.ios.bundleIdentifier,
    },
  };
};
