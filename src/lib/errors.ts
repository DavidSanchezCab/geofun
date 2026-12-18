/** El navegador no pudo bajar un pedazo de la app (Chrome, Firefox y Safari lo dicen distinto). */
export function isChunkLoadError(error: Error): boolean {
  return /dynamically imported module|Importing a module script failed|error loading dynamically imported module|Loading chunk/i.test(error.message)
}
