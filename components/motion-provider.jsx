'use client'
import { MotionConfig } from 'framer-motion'

/** Makes every Framer Motion animation follow the system "reduce motion" setting. */
export function MotionProvider({ children }) {
    return <MotionConfig reducedMotion="user">{children}</MotionConfig>
}
