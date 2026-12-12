// Paleta y tipografía compartidas. El mapa conserva su propio tema y controles.
export const PORTAL_TOKENS = `
:root{--eu-paper:#eef1f2;--eu-surface:#fff;--eu-ink:#0d2b33;--eu-muted:#4d6269;--eu-accent:#0b5563;--eu-line:#c9d4d7;--eu-soft:#e2ebec;--eu-lime:#f2b705;--eu-amber:#f2b705;--eu-radius:6px;--eu-font:Overpass,"Segoe UI",system-ui,-apple-system,Roboto,"Helvetica Neue",Arial,sans-serif}
`

export const PORTAL_BASE_CSS = PORTAL_TOKENS + `
*{box-sizing:border-box}
html{color-scheme:light}
body{margin:0;background:var(--eu-paper);color:var(--eu-ink);font:16px/1.55 var(--eu-font)}
h1,h2,h3{font-family:var(--eu-font);color:var(--eu-ink);line-height:1.14;letter-spacing:-.02em;font-weight:800}
body{font-variant-numeric:tabular-nums}
button,input,select,textarea{border-radius:6px}
button,input,select,textarea{font:inherit}
[hidden]{display:none!important}
:focus-visible{outline:3px solid #0b5563;outline-offset:3px}
body.dark{--eu-accent:#63c7d6}
@media(prefers-reduced-motion:reduce){*,*::before,*::after{scroll-behavior:auto!important;animation:none!important;transition:none!important}}
`
