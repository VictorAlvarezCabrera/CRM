'use client'

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react'

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'

// crypto.randomUUID() requires HTTPS. This helper works in HTTP dev too.
function uuid(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID()
    }
    // Fallback: RFC 4122 v4 using getRandomValues or Math.random
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r =
            typeof crypto !== 'undefined' && crypto.getRandomValues
                ? crypto.getRandomValues(new Uint8Array(1))[0] % 16
                : Math.floor(Math.random() * 16)
        const v = c === 'x' ? r : (r & 0x3) | 0x8
        return v.toString(16)
    })
}

// ─── Types ────────────────────────────────────────────────────────────────────
interface User {
    id: string
    email: string
    name: string
    tenantId: string
    homeTenantId?: string
    sharedFolderIds?: string[] | null
    sharedFolderAccess?: Record<string, 'view' | 'edit'> | null
}

interface AuthContextType {
    user: User | null
    isLoading: boolean
    login: (email: string, password: string) => Promise<{ success: boolean; error?: string }>
    register: (name: string, email: string, password: string) => Promise<{ success: boolean; error?: string }>
    joinSharedFolder: (accessCode: string) => Promise<{ success: boolean; error?: string }>
    leaveSharedFolder: (folderId: string) => Promise<{ success: boolean; error?: string }>
    logout: () => void
}

// ─── Storage keys ─────────────────────────────────────────────────────────────
const SESSION_KEY = 'crm_session'
const USERS_KEY = 'crm_users'

// ─── Helpers ──────────────────────────────────────────────────────────────────
type StoredUser = User & { password: string }

const getStoredUsers = (): StoredUser[] => {
    try {
        return JSON.parse(localStorage.getItem(USERS_KEY) || '[]')
    } catch {
        return []
    }
}

const saveStoredUsers = (users: StoredUser[]) => {
    localStorage.setItem(USERS_KEY, JSON.stringify(users))
}

const saveSessionUser = (sessionUser: User) => {
    localStorage.setItem(SESSION_KEY, JSON.stringify(sessionUser))
}

// ─── Context ──────────────────────────────────────────────────────────────────
const AuthContext = createContext<AuthContextType | null>(null)

export function AuthProvider({ children }: { children: React.ReactNode }) {
    const [user, setUser] = useState<User | null>(null)
    const [isLoading, setIsLoading] = useState(true)

    // Rehydrate session from localStorage on mount
    useEffect(() => {
        try {
            const stored = localStorage.getItem(SESSION_KEY)
            if (stored) setUser(JSON.parse(stored))
        } catch {
            // corrupt storage — ignore
        } finally {
            setIsLoading(false)
        }
    }, [])

    useEffect(() => {
        if (!user || user.homeTenantId || user.sharedFolderIds?.length) return

        const nextUser = { ...user, homeTenantId: user.tenantId }
        setUser(nextUser)
        saveSessionUser(nextUser)
        saveStoredUsers(
            getStoredUsers().map((storedUser) =>
                storedUser.id === user.id
                    ? { ...storedUser, homeTenantId: storedUser.homeTenantId || storedUser.tenantId }
                    : storedUser
            )
        )
    }, [user])

    useEffect(() => {
        async function refreshSharedAccess() {
            if (!user?.tenantId || !user.sharedFolderIds?.length) return

            try {
                const nextAccessEntries = await Promise.all(
                    user.sharedFolderIds.map(async (folderId) => {
                        const query = new URLSearchParams({
                            folderId,
                            userId: user.id,
                            userEmail: user.email,
                        })

                        const res = await fetch(`${API_URL}/api/workspace/my-access?${query.toString()}`, {
                            headers: { 'x-tenant-id': user.tenantId },
                        })
                        const json = await res.json()
                        if (!res.ok || !json.success) return null
                        return [folderId, (json.data?.accessLevel || 'edit') as 'view' | 'edit'] as const
                    })
                )

                const filteredAccessEntries = nextAccessEntries.filter(
                    (entry): entry is readonly [string, 'view' | 'edit'] => entry !== null
                )
                const nextAccess = Object.fromEntries(filteredAccessEntries)
                const sameAccess = JSON.stringify(user.sharedFolderAccess || {}) === JSON.stringify(nextAccess)
                if (sameAccess) return

                const nextUser = { ...user, sharedFolderAccess: nextAccess }
                setUser(nextUser)
                saveSessionUser(nextUser)
                saveStoredUsers(
                    getStoredUsers().map((storedUser) =>
                        storedUser.id === user.id
                            ? { ...storedUser, sharedFolderAccess: nextAccess }
                            : storedUser
                    )
                )
            } catch {
                // ignore refresh errors
            }
        }

        void refreshSharedAccess()
    }, [user?.tenantId, user?.sharedFolderIds, user?.id, user?.email, user?.sharedFolderAccess])

    // ── Login ──────────────────────────────────────────────────────────────────
    const login = useCallback(async (email: string, password: string) => {
        await new Promise((r) => setTimeout(r, 500)) // simulate latency

        const users = getStoredUsers()
        const match = users.find(
            (u) => u.email.toLowerCase() === email.toLowerCase() && u.password === password
        )

        if (!match) {
            return { success: false, error: 'Email o contraseña incorrectos.' }
        }

        const { password: _pw, ...sessionUser } = match
        setUser(sessionUser)
        saveSessionUser(sessionUser)
        return { success: true }
    }, [])

    // ── Register ───────────────────────────────────────────────────────────────
    const register = useCallback(async (name: string, email: string, password: string) => {
        await new Promise((r) => setTimeout(r, 500)) // simulate latency

        const users = getStoredUsers()

        // Check for duplicate email
        if (users.some((u) => u.email.toLowerCase() === email.toLowerCase())) {
            return { success: false, error: 'Ya existe una cuenta con ese email.' }
        }

        // Each new user gets their own tenant UUID
        const tenantId = uuid()
        const id = uuid()

        const newUser: StoredUser = {
            id,
            email: email.toLowerCase(),
            name,
            password,
            tenantId,
            homeTenantId: tenantId,
            sharedFolderIds: null,
            sharedFolderAccess: null,
        }
        saveStoredUsers([...users, newUser])

        // Log them in immediately after registering
        const { password: _pw, ...sessionUser } = newUser
        setUser(sessionUser)
        saveSessionUser(sessionUser)
        return { success: true }
    }, [])

    const joinSharedFolder = useCallback(async (accessCode: string) => {
        if (!user) {
            return { success: false, error: 'No hay una sesión activa.' }
        }

        try {
            const res = await fetch(`${API_URL}/workspace/join-folder`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    accessCode,
                    userId: user.id,
                    userEmail: user.email,
                    userName: user.name,
                }),
            })
            const json = await res.json()

            if (!res.ok || !json.success) {
                return { success: false, error: json.error || 'No se pudo unir a la empresa.' }
            }

            const nextTenantId = json.data.tenantId
            const currentSharedFolderIds = user.sharedFolderIds || []
            const nextFolderIds = Array.from(new Set([...currentSharedFolderIds, json.data.folderId]))

            if (user.sharedFolderIds?.length && user.tenantId !== nextTenantId) {
                return { success: false, error: 'Solo puedes combinar carpetas compartidas de la misma empresa.' }
            }

            const nextUser: User = {
                ...user,
                homeTenantId: user.homeTenantId || user.tenantId,
                tenantId: nextTenantId,
                sharedFolderIds: nextFolderIds,
                sharedFolderAccess: {
                    ...(user.sharedFolderAccess || {}),
                    [json.data.folderId]: json.data.accessLevel || 'edit',
                },
            }

            const users = getStoredUsers().map((storedUser) =>
                storedUser.id === user.id
                    ? {
                        ...storedUser,
                        homeTenantId: storedUser.homeTenantId || storedUser.tenantId,
                        tenantId: nextTenantId,
                        sharedFolderIds: nextFolderIds,
                        sharedFolderAccess: {
                            ...(storedUser.sharedFolderAccess || {}),
                            [json.data.folderId]: json.data.accessLevel || 'edit',
                        },
                    }
                    : storedUser
            )

            saveStoredUsers(users)
            saveSessionUser(nextUser)
            setUser(nextUser)
            return { success: true }
        } catch {
            return { success: false, error: 'No se pudo validar el código de carpeta.' }
        }
    }, [user])

    const leaveSharedFolder = useCallback(async (folderId: string) => {
        if (!user?.sharedFolderIds?.includes(folderId)) {
            return { success: false, error: 'No estás dentro de ninguna carpeta compartida.' }
        }
        const nextFolderIds = (user.sharedFolderIds || []).filter((id) => id !== folderId)

        if (nextFolderIds.length === 0 && !user.homeTenantId) {
            return { success: false, error: 'No se pudo recuperar tu espacio original.' }
        }

        try {
            const query = new URLSearchParams({
                userId: user.id,
                userEmail: user.email,
            })
            const res = await fetch(
                `${API_URL}/workspace/folders/${folderId}/members/me?${query.toString()}`,
                { method: 'DELETE', headers: { 'x-tenant-id': user.tenantId } }
            )
            const json = await res.json().catch(() => null)

            if (!res.ok && res.status !== 404) {
                return { success: false, error: json?.error || 'No se pudo abandonar la carpeta compartida.' }
            }

            const nextAccess = { ...(user.sharedFolderAccess || {}) }
            delete nextAccess[folderId]
            const nextUser: User = {
                ...user,
                tenantId: nextFolderIds.length > 0 ? user.tenantId : user.homeTenantId || user.tenantId,
                sharedFolderIds: nextFolderIds.length > 0 ? nextFolderIds : null,
                sharedFolderAccess: nextFolderIds.length > 0 ? nextAccess : null,
            }

            saveSessionUser(nextUser)
            saveStoredUsers(
                getStoredUsers().map((storedUser) =>
                    storedUser.id === user.id
                        ? {
                            ...storedUser,
                            tenantId: nextFolderIds.length > 0
                                ? storedUser.tenantId
                                : storedUser.homeTenantId || user.homeTenantId || storedUser.tenantId,
                            homeTenantId: storedUser.homeTenantId || user.homeTenantId || storedUser.tenantId,
                            sharedFolderIds: nextFolderIds.length > 0 ? nextFolderIds : null,
                            sharedFolderAccess: nextFolderIds.length > 0 ? nextAccess : null,
                        }
                        : storedUser
                )
            )
            setUser(nextUser)
            return { success: true }
        } catch {
            return { success: false, error: 'No se pudo abandonar la carpeta compartida.' }
        }
    }, [user])

    // ── Logout ─────────────────────────────────────────────────────────────────
    const logout = useCallback(() => {
        setUser(null)
        localStorage.removeItem(SESSION_KEY)
    }, [])

    return (
        <AuthContext.Provider value={{ user, isLoading, login, register, joinSharedFolder, leaveSharedFolder, logout }}>
            {children}
        </AuthContext.Provider>
    )
}

export function useAuth() {
    const ctx = useContext(AuthContext)
    if (!ctx) throw new Error('useAuth must be used within an AuthProvider')
    return ctx
}
