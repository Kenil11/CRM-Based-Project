const documentSessions = new Map<string, Set<string>>()

export function trackCollaboratorJoined(documentId: string, userId: string) {
  const members = documentSessions.get(documentId) ?? new Set<string>()
  members.add(userId)
  documentSessions.set(documentId, members)
}

export function setDocumentCollaborators(documentId: string, userIds: Iterable<string>) {
  const next = new Set(userIds)
  if (next.size === 0) documentSessions.delete(documentId)
  else documentSessions.set(documentId, next)
}

export function getActiveCollaboratorCount(documentId: string): number {
  return documentSessions.get(documentId)?.size ?? 0
}
