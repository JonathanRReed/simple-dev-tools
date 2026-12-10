# Self-hosted typefaces

Vendored so the static export builds without a network fetch and the strict
`font-src 'self'` policy holds. All four are Latin subsets under the SIL Open
Font License 1.1.

| File | Family | What it is |
| --- | --- | --- |
| `archivo-latin-variable.woff2` | Archivo (Omnibus-Type) | Weight axis 100–900 at normal width. Interface text. Unmodified from `@fontsource-variable/archivo` (`archivo-latin-wght-normal.woff2`). |
| `archivo-display-latin-800.woff2` | Archivo (Omnibus-Type) | One static cut: expanded width (125), weight 800. Headings and the wordmark. |
| `newsreader-latin-500.woff2` | Newsreader (Production Type) | One static cut, weight 500, subset to headings (12 KB). The serif display voice of the Clay and Kiln themes. From `@fontsource/newsreader@5.2.10` (`newsreader-latin-500-normal.woff2`); see below. |
| `atkinson-hyperlegible-mono-latin-variable.woff2` | Atkinson Hyperlegible Mono (Braille Institute) | Weight axis 200–800. Code and data. Unmodified from `@fontsource-variable/atkinson-hyperlegible-mono`. |

Archivo carries both voices of the interface. Its full variable file has a
width axis as well as weight and is 90 KB; the site only ever uses two widths,
so it ships the weight-only file (35 KB) plus one instanced heading cut
(15 KB) instead.

Atkinson Hyperlegible Mono is used for code and data because it keeps `0`/`O`
and `1`/`l`/`I` distinct, which matters for hashes, IDs and tokens.

## Regenerating the heading cut

The display file is an instance of Fontsource's two-axis Archivo file
(`archivo-latin-wdth-normal.woff2`), made with fontTools:

```python
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

font = instancer.instantiateVariableFont(
    TTFont("archivo-latin-wdth-normal.woff2"), {"wdth": 125, "wght": 800}
)
font.flavor = "woff2"
font.save("archivo-display-latin-800.woff2")
```

Requires `pip install fonttools brotli`.

## Regenerating the serif heading subset

Headings only ever contain fixed interface text, so the Newsreader cut keeps
printable ASCII plus a few typographic marks (23.6 KB down to 12.4 KB). Any
other character falls back to Georgia for that glyph alone.

```bash
pyftsubset newsreader-latin-500-normal.woff2 \
  --unicodes="U+0020-007E,U+00A0,U+00B7,U+00E9,U+2013-2014,U+2018-201D,U+2026" \
  --layout-features="kern,liga" --no-hinting --desubroutinize \
  --flavor=woff2 --output-file=newsreader-latin-500.woff2
```
