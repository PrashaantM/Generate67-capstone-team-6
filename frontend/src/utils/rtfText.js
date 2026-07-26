// Minimal RTF-to-plain-text extractor used for the .rtf import preview.
//
// This is a client-side approximation only -- the server is the source of
// truth (it uses the striprtf Python library to extract text from the same
// file before parsing). Good enough to preview typical Respondus RTF
// exports: paragraph breaks, plain runs of text, and simple formatting
// (bold/italic/etc.) which is dropped without changing the text content.
//
// Destination groups the document doesn't display as body text (font
// tables, color tables, embedded objects/images, ...) are recognized by
// their control word and skipped entirely, as is any group explicitly
// marked ignorable with a leading \*.

const DESTINATION_CONTROL_WORDS = new Set([
  'fonttbl', 'colortbl', 'stylesheet', 'info', 'generator', 'pict', 'object',
  'themedata', 'datastore', 'listtable', 'listoverridetable', 'rsidtbl',
  'latentstyles', 'header', 'headerf', 'headerl', 'headerr', 'footer',
  'footerf', 'footerl', 'footerr', 'footnote', 'fldinst', 'xe', 'tc',
  'revtbl', 'wgrffmtfilter', 'panose', 'template', 'operator', 'company',
  'category', 'manager', 'keywords', 'subject', 'title', 'doccomm', 'atn',
  'bkmkstart', 'bkmkend',
])

export function rtfToPlainText (rtf) {
  let output = ''
  const groupSkipStack = []
  // \ucN scopes to the current group and says how many "substitute"
  // characters follow each \u escape (for readers that can't show the
  // actual Unicode character); default is 1 per the RTF spec.
  const ucSkipStack = [1]
  let skip = false
  let i = 0

  while (i < rtf.length) {
    const ch = rtf[i]

    if (ch === '{') {
      groupSkipStack.push(skip)
      ucSkipStack.push(ucSkipStack[ucSkipStack.length - 1])
      i += 1
      continue
    }
    if (ch === '}') {
      skip = groupSkipStack.length > 0 ? groupSkipStack.pop() : false
      if (ucSkipStack.length > 1) ucSkipStack.pop()
      i += 1
      continue
    }

    if (ch === '\\') {
      const rest = rtf.slice(i + 1)
      const wordMatch = rest.match(/^([a-zA-Z]+)(-?\d+)?[ ]?/)
      if (wordMatch) {
        const word = wordMatch[1]
        const param = wordMatch[2] !== undefined ? parseInt(wordMatch[2], 10) : null
        i += 1 + wordMatch[0].length
        if (word === 'par' || word === 'line') {
          if (!skip) output += '\n'
        } else if (word === 'tab') {
          if (!skip) output += '\t'
        } else if (word === 'uc') {
          ucSkipStack[ucSkipStack.length - 1] = param === null || Number.isNaN(param) ? 1 : param
        } else if (word === 'u' && param !== null && !Number.isNaN(param)) {
          // RTF encodes code points above 32767 as negative signed 16-bit values.
          const code = param < 0 ? param + 65536 : param
          if (!skip) output += String.fromCharCode(code)
          // Skip the substitute character(s) a non-Unicode-aware reader
          // would show instead -- otherwise they leak into the output
          // alongside the real character we just emitted.
          let toSkip = ucSkipStack[ucSkipStack.length - 1]
          while (toSkip > 0 && i < rtf.length) {
            if (rtf[i] === '{' || rtf[i] === '}') break
            if (rtf[i] === '\\' && rtf[i + 1] === "'") {
              i += 4
            } else if (rtf[i] === '\\') {
              break
            } else {
              i += 1
            }
            toSkip -= 1
          }
        } else if (DESTINATION_CONTROL_WORDS.has(word)) {
          skip = true
        }
        continue
      }

      const next = rtf[i + 1]
      if (next === '*') {
        skip = true
        i += 2
        continue
      }
      if (next === "'") {
        const hex = rtf.slice(i + 2, i + 4)
        i += 4
        if (!skip) {
          const code = parseInt(hex, 16)
          if (!Number.isNaN(code)) output += String.fromCharCode(code)
        }
        continue
      }
      if (next === '\\' || next === '{' || next === '}') {
        if (!skip) output += next
        i += 2
        continue
      }
      // Unrecognized control symbol -- drop just the backslash and symbol.
      i += 2
      continue
    }

    if (!skip) output += ch
    i += 1
  }

  return output
}
