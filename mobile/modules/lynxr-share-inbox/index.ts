import { requireOptionalNativeModule } from 'expo-modules-core';
export type SharedLink = { id: string; url: string; owner?: string | null; createdAt: string };
const native = requireOptionalNativeModule<{
  isConfigured():boolean;
  deleteOwnerData(owner:string):Promise<void>;
  setOwner(owner: string | null): void;
  list(owner: string): Promise<string>;
  acknowledge(id: string, owner: string): Promise<void>;
}>('LynxrShareInbox');
export const shareInbox = {
  available:!!native?.isConfigured(),
  deleteOwnerData:(owner:string)=>native?.deleteOwnerData(owner)??Promise.resolve(),
  setOwner: (owner: string | null):Promise<void> => { try { native?.setOwner(owner); return Promise.resolve(); } catch(error) { return Promise.reject(error); } },
  list: async (owner: string): Promise<SharedLink[]> => native ? JSON.parse(await native.list(owner)) : [],
  acknowledge: (id: string, owner: string) => native?.acknowledge(id, owner) ?? Promise.resolve(),
};
