import { Oswald, Playfair_Display, Barlow_Condensed, Inter } from 'next/font/google'

// Heading fonts for gym websites (body text stays a clean sans).
export const oswald = Oswald({ subsets: ['latin'], weight: ['500', '600', '700'], variable: '--site-font-bold', display: 'swap' })
export const playfair = Playfair_Display({ subsets: ['latin'], weight: ['500', '600', '700'], style: ['normal', 'italic'], variable: '--site-font-elegant', display: 'swap' })
export const barlow = Barlow_Condensed({ subsets: ['latin'], weight: ['600', '700', '800'], style: ['normal', 'italic'], variable: '--site-font-athletic', display: 'swap' })
export const inter = Inter({ subsets: ['latin'], variable: '--site-font-body', display: 'swap' })

export const fontVars = [oswald.variable, playfair.variable, barlow.variable, inter.variable].join(' ')
