'use client'
import { useState, useEffect, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Bell, CheckCircle2, Circle, AlertCircle, Info } from 'lucide-react'
import { getNotifications, markAsRead, markAllAsRead } from '@/actions/db/notifications'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { toast } from 'sonner'
import { useBrand } from './brand-provider'

export function NotificationDropdown() {
    const { brand } = useBrand()
    const router = useRouter()
    const [open, setOpen] = useState(false)
    const [notifications, setNotifications] = useState([])
    const [loading, setLoading] = useState(true)
    const [serverUnread, setServerUnread] = useState(0)

    const fetchNots = async () => {
        try {
            const res = await getNotifications()
            if (res?.success) {
                setNotifications(res.items || [])
                setServerUnread(res.unreadCount || 0)
            }
        } catch { /* offline: keep the last known list */ }
        setLoading(false)
    }

    useEffect(() => {
        fetchNots()
        // Near-real-time: refresh every 30s while the tab is visible, and when it regains focus.
        const iv = setInterval(() => { if (document.visibilityState === 'visible') fetchNots() }, 30000)
        const onVisible = () => { if (document.visibilityState === 'visible') fetchNots() }
        document.addEventListener('visibilitychange', onVisible)
        return () => { clearInterval(iv); document.removeEventListener('visibilitychange', onVisible) }
    }, [])

    // Esc or a tap anywhere outside closes the panel. (The header's blur
    // effect confines a full-screen backdrop to the header itself, so an
    // outside tap is detected on the document instead.)
    const rootRef = useRef(null)
    useEffect(() => {
        if (!open) return
        const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
        const onDown = (e) => { if (rootRef.current && !rootRef.current.contains(e.target)) setOpen(false) }
        document.addEventListener('keydown', onKey)
        document.addEventListener('pointerdown', onDown)
        return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('pointerdown', onDown) }
    }, [open])

    const unreadCount = Math.max(serverUnread, notifications.filter(n => !n.read).length)

    const handleRead = async (id, url) => {
        const wasUnread = notifications.some(n => n.id === id && !n.read)
        setNotifications(prev => prev.map(n => n.id === id ? { ...n, read: true } : n))
        if (wasUnread) {
            setServerUnread(c => Math.max(0, c - 1))
            try { await markAsRead(id) } catch { /* stays unread on the server; the next refresh shows it again */ }
        }
        if (url) {
            router.push(url)
            setOpen(false)
        }
    }

    const handleMarkAll = async () => {
        setNotifications(prev => prev.map(n => ({ ...n, read: true })))
        setServerUnread(0)
        let res
        try { res = await markAllAsRead() } catch { res = { error: true } }
        if (res?.error) {
            toast.error("Couldn't mark notifications as read. Please try again.")
            fetchNots()
        } else {
            toast.success('All notifications marked as read')
        }
    }

    return (
        <div className="relative" ref={rootRef}>
            <motion.button
                aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'}
                onClick={() => { setOpen(!open); if (!open) fetchNots(); }}
                whileTap={{ scale: 0.96 }}
                aria-expanded={open}
                className="relative h-10 w-10 md:h-9 md:w-9 rounded-lg border border-border flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-accent transition-colors duration-150"
            >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                    <motion.span
                        key={unreadCount}
                        initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 500, damping: 28 }}
                        className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full flex items-center justify-center text-[10px] font-semibold text-white tabular-nums ring-2 ring-background"
                        style={{ background: brand.primaryColor }}
                    >
                        {unreadCount > 9 ? '9+' : unreadCount}
                    </motion.span>
                )}
            </motion.button>

            <AnimatePresence>
                {open && (
                    <>
                        <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
                        <motion.div
                            initial={{ opacity: 0, y: -4, scale: 0.98 }}
                            animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: 0.18, ease: [0.22, 1, 0.36, 1] } }}
                            exit={{ opacity: 0, y: -4, scale: 0.98, transition: { duration: 0.12 } }}
                            style={{ transformOrigin: 'top right' }}
                            className="fixed sm:absolute right-2 sm:right-0 left-2 sm:left-auto top-16 sm:top-12 z-50 sm:w-[22rem] max-h-[70dvh] sm:max-h-[440px] bg-popover text-popover-foreground border border-border rounded-xl shadow-2xl shadow-black/25 flex flex-col overflow-hidden"
                        >
                            <div className="px-4 h-12 border-b border-border flex items-center justify-between">
                                <h3 className="font-semibold text-sm">Notifications {unreadCount > 0 && <span className="text-muted-foreground font-normal">· {unreadCount} new</span>}</h3>
                                {unreadCount > 0 && (
                                    <button onClick={handleMarkAll} className="text-xs text-muted-foreground hover:text-foreground font-medium transition-colors rounded px-1.5 py-1 -mr-1.5">
                                        Mark all read
                                    </button>
                                )}
                            </div>

                            <div className="overflow-y-auto flex-1 min-h-[100px] p-2 space-y-1 custom-scrollbar">
                                {loading && notifications.length === 0 ? (
                                    <div className="space-y-2 p-2" aria-label="Loading notifications">{[0, 1, 2].map(i => <div key={i} className="h-14 rounded-lg bg-muted animate-pulse" />)}</div>
                                ) : notifications.length === 0 ? (
                                    <div className="p-6 text-center flex flex-col items-center">
                                        <div className="h-10 w-10 rounded-full bg-muted flex items-center justify-center mb-3">
                                            <CheckCircle2 className="h-5 w-5 text-muted-foreground" />
                                        </div>
                                        <div className="text-sm font-medium">You're all caught up!</div>
                                        <div className="text-xs text-muted-foreground mt-1">No new notifications in your feed.</div>
                                    </div>
                                ) : (
                                    notifications.map(n => (
                                        <button
                                            key={n.id}
                                            onClick={() => handleRead(n.id, n.url)}
                                            className={`w-full text-left p-3 rounded-lg transition-colors duration-150 flex gap-3 group items-start ${n.read ? 'hover:bg-accent/60' : 'bg-accent/50 hover:bg-accent'}`}
                                        >
                                            <div className="shrink-0 mt-0.5">
                                                {n.read ? (
                                                    <Circle className="h-2 w-2 text-muted-foreground/40 mt-1" />
                                                ) : (
                                                    <div className="h-2 w-2 rounded-full mt-1" style={{ background: brand.primaryColor }} />
                                                )}
                                            </div>
                                            <div className="flex-1 min-w-0">
                                                <div className={`text-[13.5px] tracking-tight truncate ${n.read ? 'text-foreground/75 font-medium' : 'text-foreground font-semibold'}`}>
                                                    {n.title}
                                                </div>
                                                <div className="text-xs mt-1 leading-snug line-clamp-2 text-muted-foreground">
                                                    {n.message}
                                                </div>
                                                <div className="text-[11px] text-muted-foreground/80 mt-1.5 tabular-nums">{new Date(n.createdAt).toLocaleDateString()}</div>
                                            </div>
                                        </button>
                                    ))
                                )}
                            </div>
                        </motion.div>
                    </>
                )}
            </AnimatePresence>
        </div>
    )
}
