import { create } from 'zustand';

interface UiState {
  readonly activeModal: string | null;
  setActiveModal: (modal: string | null) => void;
}

export const useUiStore = create<UiState>((set) => ({
  activeModal: null,
  setActiveModal: (activeModal) => set({ activeModal }),
}));
