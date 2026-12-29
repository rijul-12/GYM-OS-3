// BGM motion standard. Use these instead of ad-hoc durations so every portal
// moves the same way. Framer Motion respects the system "reduce motion"
// setting through <MotionProvider> (components/motion-provider.jsx).

export const EASE_OUT = [0.22, 1, 0.36, 1]

export const DURATION = {
    fast: 0.15, // hover, press, small state changes
    base: 0.22, // menus, popovers, list items
    slow: 0.32, // page entry, modals, charts
}

export const transition = {
    fast: { duration: DURATION.fast, ease: EASE_OUT },
    base: { duration: DURATION.base, ease: EASE_OUT },
    slow: { duration: DURATION.slow, ease: EASE_OUT },
    // Exits are quicker than entries so closing never feels sluggish.
    exit: { duration: 0.12, ease: [0.4, 0, 1, 1] },
}

/** Page or section entry: a short fade with a few pixels of lift. */
export const fadeUp = {
    initial: { opacity: 0, y: 6 },
    animate: { opacity: 1, y: 0, transition: transition.slow },
}

/** Container that reveals its children one after another, briefly. */
export const stagger = (step = 0.04) => ({
    animate: { transition: { staggerChildren: step } },
})
