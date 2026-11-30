import type { ReactElement } from 'react'
import type { DocumentProps } from '@react-pdf/renderer'

/** Génère un PDF (moteur chargé à la demande) et le télécharge */
export async function exportPdf(build: () => Promise<ReactElement<DocumentProps>>, fileName: string): Promise<void> {
  const [{ pdf }, doc] = await Promise.all([import('@react-pdf/renderer'), build()])
  const blob = await pdf(doc).toBlob()
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
