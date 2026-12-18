import {writerReleaseAvailable} from '../../shared/product';
export {localTestHost} from '../../shared/product';
/** Shared coordinated-writer release gate; availability never grants entitlement. */
export const creatorQueueAvailable=writerReleaseAvailable;
