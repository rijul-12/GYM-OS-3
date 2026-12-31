'use client'
import { createContext, useContext } from 'react'

// Feature switches the member portal's navigation needs (set by the server layout).
const Ctx = createContext({ progress: false })
export function PortalFlagsProvider({ value, children }) { return <Ctx.Provider value={value}>{children}</Ctx.Provider> }
export const usePortalFlags = () => useContext(Ctx)
