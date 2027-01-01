import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, extname, join, parse, resolve } from 'node:path'

const [input, destination] = process.argv.slice(2)
if (!input) {
  console.error('Usage: npm run extract -- <local.pdf|local.docx> [output.txt]')
  process.exit(1)
}

try {
  const format = extname(input).toLowerCase()
  const source = await readFile(input)
  let output
  if (format === '.pdf') {
    const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs')
    const packageRoot = dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'))
    const loading = getDocument({
      data: new Uint8Array(source),
      standardFontDataUrl: join(packageRoot, 'standard_fonts') + '/',
      cMapUrl: join(packageRoot, 'cmaps') + '/',
      cMapPacked: true,
      disableFontFace: true,
      useSystemFonts: false,
      isEvalSupported: false,
    })
    const pages = []
    const empty = []
    try {
      const pdf = await loading.promise
      for (let index = 1; index <= pdf.numPages; index++) {
        const page = await pdf.getPage(index)
        const content = await page.getTextContent()
        const text = content.items.flatMap(item => 'str' in item ? [item.str + (item.hasEOL ? '\n' : ' ')] : []).join('').trim()
        if (!text) empty.push(index)
        pages.push(`--- Page ${index} ---\n${text || '[No embedded text. This page needs OCR or manual transcription.]'}`)
        page.cleanup()
      }
      if (empty.length) console.warn(`Pages without embedded text: ${empty.join(', ')}.`)
    } finally {
      await loading.destroy()
    }
    output = pages.join('\n\n')
  } else if (format === '.docx') {
    const { default: mammoth } = await import('mammoth')
    const extracted = await mammoth.extractRawText({ buffer: source })
    for (const message of extracted.messages) console.warn(message.message)
    output = extracted.value
  } else {
    throw new Error('Choose a local PDF or DOCX file.')
  }
  const file = resolve(destination ?? `private/${parse(input).name}.txt`)
  if (file.toLowerCase() === resolve(input).toLowerCase()) throw new Error('Choose a separate path for extracted text.')
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, output.trimEnd() + '\n', { flag: 'wx' })
  console.log(`Extracted text saved to ${file}`)
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
}
