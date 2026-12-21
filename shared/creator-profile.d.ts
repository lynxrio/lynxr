export const niches:readonly string[];
export const steps:readonly ['profile','niches','goals','connections','brand','voice','complete'];
export type OnboardingStep=typeof steps[number];
export type CreatorProfile={version:1;step:OnboardingStep;username?:string;niches:string[];weeklyGoal:number;consistency:'build'|'maintain';eligibilityConfirmedAt?:string;analysisConsent?:{policy:'creator-analysis-v1';at:string}|null;completedAt?:string;updatedAt?:string};
export type ProfilePatch={name?:string;username?:string;niches?:string[];weeklyGoal?:number;consistency?:'build'|'maintain';adult?:true;step?:OnboardingStep;analysisConsent?:boolean};
export function readProfile(data:object):CreatorProfile;
export function saveProfile<T extends object>(data:T,patch:ProfilePatch,now:string):T&{creatorProfile:CreatorProfile};
