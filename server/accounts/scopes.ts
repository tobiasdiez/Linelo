/** Granted scopes as Better Auth stores them: comma separated (spaces tolerated). */
function granted(scope: string | null): string[] {
  return scope ? scope.split(/[\s,]+/).filter(entry => entry.length > 0) : []
}

/** Whether every required scope was granted, ignoring case and a resource prefix such as `https://graph.microsoft.com/`. */
function includes(grantedScopes: readonly string[], required: readonly string[]): boolean {
  const normalized = grantedScopes.map(scope => scope.toLowerCase())
  return required.every(scope => {
    const wanted = scope.toLowerCase()
    return normalized.some(entry => entry === wanted || entry.endsWith(`/${wanted}`))
  })
}

const scopes = { granted, includes }

export default scopes
