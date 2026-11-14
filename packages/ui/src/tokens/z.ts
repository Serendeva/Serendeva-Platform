/** Stacking layers. Pick a named layer; never write a raw z-index. */
export const z = { base: 0, sticky: 10, dropdown: 20, overlay: 30, modal: 40, toast: 50 } as const;

export type ZLayer = keyof typeof z;
