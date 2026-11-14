/** Corner radii in px. `lg` (20) is the signature shape: cards, images and buttons. */
export const radius = { sm: 8, md: 12, lg: 20, xl: 28, full: 9999 } as const;

export type RadiusName = keyof typeof radius;
