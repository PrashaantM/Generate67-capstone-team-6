import { Mark, mergeAttributes } from '@tiptap/core'

// A semantic font CHOICE ("serif" | "sans" | "mono"), not a raw CSS
// font-family -- deliberately narrow so there's nothing to sanitize beyond
// membership in a fixed set (see backend/app/services/rich_text.py, which
// this mirrors exactly: same three choices, same <font face="..."> markup),
// and each renderer (browser, PDF, DOCX) maps the choice to whatever font
// name it actually has available.
export const FONT_CHOICES = ['serif', 'sans', 'mono']

const RichTextFontMark = Mark.create({
  name: 'fontChoice',

  addAttributes() {
    return {
      face: {
        default: null,
        parseHTML: (element) => element.getAttribute('face'),
        renderHTML: (attributes) => (attributes.face ? { face: attributes.face } : {}),
      },
    }
  },

  parseHTML() {
    return [{ tag: 'font[face]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['font', mergeAttributes(HTMLAttributes), 0]
  },

  addCommands() {
    return {
      setFontChoice:
        (face) =>
        ({ commands }) =>
          FONT_CHOICES.includes(face) ? commands.setMark(this.name, { face }) : false,
      unsetFontChoice:
        () =>
        ({ commands }) =>
          commands.unsetMark(this.name),
    }
  },
})

export default RichTextFontMark
