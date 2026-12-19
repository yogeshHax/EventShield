import type { Transition, Variants } from 'framer-motion';

/** Shared motion language: calm, architectural, no bouncy springs. */
export const EASE_OUT = [0.22, 1, 0.36, 1] as const;
export const EASE_IN_OUT = [0.65, 0, 0.35, 1] as const;

export const DUR = {
  instant: 0.12,
  fast: 0.18,
  base: 0.28,
  slow: 0.45,
  spatial: 0.65,
} as const;

export const transition = {
  fast: { duration: DUR.fast, ease: EASE_OUT } satisfies Transition,
  base: { duration: DUR.base, ease: EASE_OUT } satisfies Transition,
  slow: { duration: DUR.slow, ease: EASE_OUT } satisfies Transition,
  spatial: { duration: DUR.spatial, ease: EASE_OUT } satisfies Transition,
  exit: { duration: DUR.instant, ease: EASE_IN_OUT } satisfies Transition,
};

/** Workspace route entrance: a short, consistent fade and lift. */
export const pageVariants: Variants = {
  initial: { opacity: 0, y: 6 },
  enter: { opacity: 1, y: 0, transition: { duration: DUR.base, ease: EASE_OUT } },
  exit: { opacity: 0, y: 0, transition: { duration: DUR.instant, ease: EASE_IN_OUT } },
};

/** Scroll-revealed section block. */
export const revealVariants: Variants = {
  hidden: { opacity: 0, y: 14 },
  visible: { opacity: 1, y: 0, transition: { duration: DUR.slow, ease: EASE_OUT } },
};

export const staggerParent: Variants = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.06, delayChildren: 0.04 } },
};

export const staggerChild: Variants = {
  hidden: { opacity: 0, y: 10 },
  visible: { opacity: 1, y: 0, transition: { duration: DUR.base, ease: EASE_OUT } },
};

/** Inspector / contextual overlay: slides a small distance from the right edge. */
export const inspectorVariants: Variants = {
  hidden: { opacity: 0, x: 14 },
  visible: { opacity: 1, x: 0, transition: { duration: DUR.base, ease: EASE_OUT } },
  exit: { opacity: 0, x: 10, transition: { duration: DUR.fast, ease: EASE_IN_OUT } },
};

export const dropdownVariants: Variants = {
  hidden: { opacity: 0, y: -4, scale: 0.985 },
  visible: { opacity: 1, y: 0, scale: 1, transition: { duration: DUR.fast, ease: EASE_OUT } },
  exit: { opacity: 0, y: -4, scale: 0.985, transition: { duration: DUR.instant, ease: EASE_IN_OUT } },
};
