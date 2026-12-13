import {socialAvailability} from '../../shared/product';
import type { Export, Project } from './studio/model';

export type Destination = 'instagram' | 'tiktok' | 'other';
export const destinations: { id: Destination; label: string; openURL?: string }[] = [
  { id: 'instagram', label: 'Instagram', openURL: 'https://www.instagram.com/' },
  { id: 'tiktok', label: 'TikTok', openURL: 'https://www.tiktok.com/' },
  { id: 'other', label: 'Other apps' },
];
export type HandoffResult = 'saved' | 'shared' | 'cancelled';
export const outcomeText: Record<HandoffResult, string> = {
  saved: 'Saved to Photos. Your original is still in Lynxr.',
  shared: 'iOS completed the selected activity. Publication has not been confirmed.',
  cancelled: 'Sharing cancelled. Your video is still in Lynxr.',
};
// No API path is enabled by a client flag, mock account or selected destination.
export function publishingGate(_destination: Destination) {
  return { enabled: false as const, reason: socialAvailability(_destination).map(item=>item.reason).join(' ') || 'Choose an app in iOS sharing. Publication is not confirmed by sharing.' };
}
export function exportEligibility(project: Project, owner: string, exportID: string): Export {
  if (project.ownerId !== owner) throw new Error('This video belongs to another account.');
  const video = project.exports.find(e => e.id === exportID);
  if (!video || video.status !== 'done' || !/^exports\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.mp4$/i.test(video.file)
    || !Number.isFinite(video.duration) || video.duration! <= 0 || !Number.isFinite(video.width) || video.width! <= 0
    || !Number.isFinite(video.height) || video.height! <= 0) throw new Error('Choose a completed, playable MP4 export.');
  return video;
}
/** Single in-flight OS action; completion is validated and never upgraded to published. */
export function handoffSession(currentOwner: () => string | null, owner: string) {
  let active = false;
  return async (action: () => Promise<unknown>): Promise<HandoffResult> => {
    if (active) throw new Error('Finish the current save or share first.');
    if (currentOwner() !== owner) throw new Error('Your account changed.');
    active = true;
    try {
      const result = await action();
      if (currentOwner() !== owner) throw new Error('Your account changed.');
      if (result !== 'saved' && result !== 'shared' && result !== 'cancelled') throw new Error('The sharing result could not be confirmed. Your original is retained.');
      return result;
    } finally { active = false; }
  };
}
