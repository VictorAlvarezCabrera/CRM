'use client'

import { useAuth } from '@/lib/auth-context'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Mail, Shield, User as UserIcon, Loader2 } from 'lucide-react'
import { useState, useEffect } from 'react'
import { useSearchParams, useRouter } from 'next/navigation'

export function SettingsView() {
    const { user, joinSharedFolder } = useAuth()
    const searchParams = useSearchParams()
    const router = useRouter()

    const [isGoogleConnected, setIsGoogleConnected] = useState(false)
    const [googleEmail, setGoogleEmail] = useState<string | null>(null)
    const [isLoadingGoogle, setIsLoadingGoogle] = useState(true)
    const [joinCode, setJoinCode] = useState('')
    const [isJoiningFolder, setIsJoiningFolder] = useState(false)
    const [notification, setNotification] = useState<{ type: 'success' | 'error', message: string } | null>(null)

    useEffect(() => {
        // Check URL params for OAuth callback result
        const success = searchParams.get('success')
        const error = searchParams.get('error')
        const reason = searchParams.get('reason')

        if (success === 'google_connected') {
            setNotification({ type: 'success', message: '¡Cuenta de Google vinculada con éxito!' })
            // Clean up URL
            router.replace('/?settings=true')
        } else if (error) {
            const message = reason
                ? `Hubo un error al vincular la cuenta: ${reason}`
                : 'Hubo un error al vincular la cuenta. Inténtalo de nuevo.'
            setNotification({ type: 'error', message })
            router.replace('/?settings=true')
        }

        // Check backend for current Google connection status
        async function fetchGoogleStatus() {
            if (!user?.tenantId) return
            try {
                const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'}/api/google/status`, {
                    headers: { 'x-tenant-id': user.tenantId }
                })
                const data = await res.json()
                if (data.connected) {
                    setIsGoogleConnected(true)
                    setGoogleEmail(data.email)
                }
            } catch (error) {
                console.error('Failed to check google status', error)
            } finally {
                setIsLoadingGoogle(false)
            }
        }

        fetchGoogleStatus()
    }, [user?.tenantId, searchParams, router])

    const handleConnectGoogle = () => {
        if (!user?.tenantId) return
        // Redirect to backend OAuth route
        window.location.href = `${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'}/auth/google?tenantId=${user.tenantId}`
    }

    const handleDisconnectGoogle = async () => {
        if (!user?.tenantId) return
        setIsLoadingGoogle(true)
        try {
            await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'}/api/google/disconnect`, {
                method: 'POST',
                headers: { 'x-tenant-id': user.tenantId }
            })
            setIsGoogleConnected(false)
            setGoogleEmail(null)
            setNotification({ type: 'success', message: 'Cuenta de Google desvinculada.' })
        } catch (error) {
            setNotification({ type: 'error', message: 'Error al desvincular la cuenta.' })
        } finally {
            setIsLoadingGoogle(false)
        }
    }

    const handleJoinFolder = async () => {
        if (!joinCode.trim()) return
        setIsJoiningFolder(true)
        const result = await joinSharedFolder(joinCode.trim())
        if (result.success) {
            setNotification({ type: 'success', message: 'Te has unido a la carpeta compartida correctamente.' })
            setJoinCode('')
            window.location.reload()
        } else {
            setNotification({ type: 'error', message: result.error || 'No se pudo unir a la carpeta.' })
            setIsJoiningFolder(false)
        }
    }

    return (
        <div className="space-y-6 max-w-4xl mx-auto pb-10">
            {/* Header */}
            <div>
                <h1 className="text-2xl font-semibold text-foreground">Ajustes</h1>
                <p className="mt-1 text-sm text-muted-foreground">
                    Gestiona tu perfil, preferencias y conexiones con otras aplicaciones.
                </p>
            </div>

            {notification && (
                <div className={`p-4 rounded-lg text-sm ${notification.type === 'success' ? 'bg-emerald-50 text-emerald-600 border border-emerald-200' : 'bg-red-50 text-red-600 border border-red-200'}`}>
                    {notification.message}
                </div>
            )}

            <div className="grid gap-6">
                {/* Profile Info */}
                <Card className="shadow-sm border-border/50">
                    <CardHeader>
                        <CardTitle className="text-lg">Perfil del Usuario</CardTitle>
                        <CardDescription>
                            Información básica de tu cuenta en el CRM.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        <div className="flex items-center gap-4 mb-6">
                            <div className="h-16 w-16 rounded-full bg-primary/10 flex items-center justify-center text-primary text-xl font-semibold">
                                {user?.name?.charAt(0).toUpperCase() || 'U'}
                            </div>
                            <div>
                                <p className="font-medium text-foreground">{user?.name}</p>
                                <p className="text-sm text-muted-foreground">{user?.email}</p>
                            </div>
                        </div>

                        <div className="grid gap-4 sm:grid-cols-2">
                            <div className="space-y-2">
                                <Label htmlFor="name">Nombre completo</Label>
                                <div className="relative">
                                    <UserIcon className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                                    <Input id="name" defaultValue={user?.name} className="pl-9" readOnly />
                                </div>
                                <p className="text-xs text-muted-foreground">Contacta con el administrador para cambiar tu nombre.</p>
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="email">Correo electrónico</Label>
                                <div className="relative">
                                    <Mail className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                                    <Input id="email" type="email" defaultValue={user?.email} className="pl-9" readOnly />
                                </div>
                            </div>
                        </div>

                        <div className="space-y-2 pt-2">
                            <Label>ID de Inquilino (Tenant ID)</Label>
                            <div className="relative">
                                <Shield className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                                <Input value={user?.tenantId} className="pl-9 font-mono text-xs text-muted-foreground bg-muted" readOnly />
                            </div>
                            <p className="text-xs text-muted-foreground">Este es tu identificador único de espacio de trabajo.</p>
                        </div>
                    </CardContent>
                </Card>

                <Card className="shadow-sm border-border/50">
                    <CardHeader>
                        <CardTitle className="text-lg">Unirse a carpeta compartida</CardTitle>
                        <CardDescription>
                            Introduce un código para acceder a una carpeta que te haya compartido otra persona.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-3">
                        <Label htmlFor="shared-folder-code">Código de carpeta</Label>
                        <div className="flex gap-2">
                            <Input
                                id="shared-folder-code"
                                value={joinCode}
                                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                                placeholder="Introduce el código"
                                className="font-mono"
                            />
                            <Button onClick={handleJoinFolder} disabled={!joinCode.trim() || isJoiningFolder}>
                                {isJoiningFolder ? 'Entrando...' : 'Entrar'}
                            </Button>
                        </div>
                    </CardContent>
                </Card>

                {/* Integrations */}
                <Card className="shadow-sm border-border/50">
                    <CardHeader>
                        <CardTitle className="text-lg">Integraciones</CardTitle>
                        <CardDescription>
                            Conecta tu CRM con herramientas externas.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-4 rounded-lg border border-border bg-card">
                            <div className="flex items-center gap-4">
                                <div className="h-10 w-10 flex items-center justify-center bg-white rounded-full p-2 border border-border shrink-0 shadow-sm">
                                    {/* Google G Logo SVG */}
                                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" className="w-full h-full">
                                        <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                                        <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                                        <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                                        <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                                    </svg>
                                </div>
                                <div>
                                    <h3 className="font-semibold text-foreground">Google / Gmail API</h3>
                                    <p className="text-sm text-muted-foreground">Lee tus correos y registra las actividades automáticamente en tus clientes.</p>
                                    {isGoogleConnected && googleEmail && (
                                        <p className="text-xs font-medium text-emerald-600 mt-1">Conectado como: {googleEmail}</p>
                                    )}
                                </div>
                            </div>
                            {isLoadingGoogle ? (
                                <Button variant="outline" disabled>
                                    <Loader2 className="h-4 w-4 animate-spin" />
                                </Button>
                            ) : isGoogleConnected ? (
                                <Button variant="outline" className="text-destructive hover:text-destructive hover:bg-destructive/10 border-destructive/20" onClick={handleDisconnectGoogle}>
                                    Desvincular
                                </Button>
                            ) : (
                                <Button onClick={handleConnectGoogle}>
                                    Vincular cuenta de Google
                                </Button>
                            )}
                        </div>
                    </CardContent>
                </Card>
            </div>
        </div>
    )
}
