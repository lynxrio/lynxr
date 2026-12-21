export type VoiceSummary={version:1;kind:'on_device_timing_estimate';measuredAt:string;hooks:3;recognizedWords:number;durationSeconds:number;speechSeconds:number;pauseSeconds:number;suggestedWpm:number;deliveryPreference:string;pronunciationPreference:string};
export const niches:readonly string[];
export const steps:readonly ['profile','niches','goals','connections','brand','voice','complete'];
export type OnboardingStep=typeof steps[number];
export type CreatorProfile={version:1;step:OnboardingStep;username?:string;avatar?:string|null;voiceCalibration?:VoiceSummary|null;niches:string[];weeklyGoal:number;consistency:'build'|'maintain';eligibilityConfirmedAt?:string;analysisConsent?:{policy:'creator-analysis-v1';at:string}|null;completedAt?:string;updatedAt?:string};
export type ProfilePatch={name?:string;username?:string;avatar?:string|null;voiceCalibration?:VoiceSummary|null;niches?:string[];weeklyGoal?:number;consistency?:'build'|'maintain';adult?:true;step?:OnboardingStep;analysisConsent?:boolean};
export function readProfile(data:object):CreatorProfile;
export function saveProfile<T extends object>(data:T,patch:ProfilePatch,now:string):T&{creatorProfile:CreatorProfile};
