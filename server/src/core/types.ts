export type Role = 'admin' | 'editor' | 'viewer'
export type AuthUser = { id: string; email: string; displayName: string; role: Role; avatarUrl: string | null; isActive: boolean; tokenVersion: number }
export type Variables = { requestId: string; user: AuthUser | null }
export type AppBindings = { Variables: Variables }
