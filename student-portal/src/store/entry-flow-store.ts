import { create } from 'zustand';
import { LocationType } from '@shared/enums';

/**
 * Client-side memory of the student's declared entry choice only — the
 * backend never trusts this for authorization. Centre/student credentials
 * are re-validated server-side at every step (spec sections 19-21, 95).
 */
interface EntryFlowState {
  locationType: LocationType | null;
  centreId: string | null;
  setRemote: () => void;
  setCentre: (centreId: string) => void;
  reset: () => void;
}

export const useEntryFlowStore = create<EntryFlowState>((set) => ({
  locationType: null,
  centreId: null,
  setRemote: () => set({ locationType: LocationType.REMOTE, centreId: null }),
  setCentre: (centreId) => set({ locationType: LocationType.CBT_CENTRE, centreId }),
  reset: () => set({ locationType: null, centreId: null }),
}));
