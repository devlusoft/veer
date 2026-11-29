const CODE_EXTENSIONS = '{ts,js,mts,mjs,cts,cjs,tsx,jsx}'

export const DEFAULT_SERVER_IGNORE: readonly string[] = [`**/*.{spec,test}.${CODE_EXTENSIONS}`]

export function resolveServerIgnore(userPatterns: readonly string[]): string[] {
  return [...DEFAULT_SERVER_IGNORE, ...userPatterns]
}
