import consola from 'consola'

function isSilent(): boolean {
  return (
    process.env.VEER_SILENT === 'true' ||
    process.env.CI === 'true' ||
    process.env.VITEST === 'true' ||
    process.env.NODE_ENV === 'test'
  )
}

const logger = consola.withTag('veer')

export function logInfo(message: string): void {
  if (isSilent()) return
  logger.info(message)
}

export function logSuccess(message: string): void {
  if (isSilent()) return
  logger.success(message)
}

export function logWarn(message: string): void {
  if (isSilent()) return
  logger.warn(message)
}

export function logError(message: string): void {
  if (isSilent()) return
  logger.error(message)
}

export { isSilent }