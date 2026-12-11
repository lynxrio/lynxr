// Native identity is centralized for the planned rebrand. Bundle ID changes
// affect Keychain/App Groups and should be decided before distribution.
const isRelease = process.env.LYNXR_RELEASE === '1';

module.exports = ({ config }) => {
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
      infoPlist: baseInfoPlist,
      bundleIdentifier: process.env.LYNXR_BUNDLE_ID || config.ios.bundleIdentifier,
    },
  };
};
