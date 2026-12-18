import { flags } from '../../shared/product';
// Product availability and native implementation coverage are different facts.
// A web switch never grants an entitlement or enables an undeployed service.
export const productFlags = flags;
export const nativeCoverage = {
  brands: 'partial', cloudScripts: 'partial', subscriptions: 'partial',
  generation: 'implemented-release-gated', historical: 'unmerged-research',
  liveTrends: 'unmerged-research', socialOAuth: 'blocked-service',
  camera: 'native', mediaExport: 'native',
} as const;
