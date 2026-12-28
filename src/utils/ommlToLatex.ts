/**
 * Comprehensive Client-Side Word OMML (<m:oMath> / <m:oMathPara>) -> LaTeX Converter.
 * Handles Vietnamese Math & STEM Word equations offline for KaTeX rendering:
 * fractions, radicals, integrals/sums, superscripts/subscripts, limits,
 * systems of equations, matrices, vectors/accents, overlines, delimiters, and math symbols.
 */

const UNICODE_TO_LATEX: Record<string, string> = {
  '∞': '\\infty ',
  '→': '\\to ',
  '←': '\\leftarrow ',
  '↔': '\\leftrightarrow ',
  '⇒': '\\Rightarrow ',
  '⇐': '\\Leftarrow ',
  '⇔': '\\Leftrightarrow ',
  '↦': '\\mapsto ',
  '≤': '\\le ',
  '≥': '\\ge ',
  '≠': '\\ne ',
  '≈': '\\approx ',
  '≡': '\\equiv ',
  '∼': '\\sim ',
  '≃': '\\simeq ',
  '≅': '\\cong ',
  '±': '\\pm ',
  '∓': '\\mp ',
  '×': '\\times ',
  '·': '\\cdot ',
  '∙': '\\cdot ',
  '÷': '\\div ',
  '∈': '\\in ',
  '∉': '\\notin ',
  '∋': '\\ni ',
  '⊂': '\\subset ',
  '⊃': '\\supset ',
  '⊆': '\\subseteq ',
  '⊇': '\\supseteq ',
  '∪': '\\cup ',
  '∩': '\\cap ',
  '∀': '\\forall ',
  '∃': '\\exists ',
  '∄': '\\nexists ',
  '∅': '\\emptyset ',
  '⊥': '\\perp ',
  '∥': '\\parallel ',
  '∠': '\\angle ',
  '△': '\\triangle ',
  '°': '^\\circ ',
  '′': "'",
  '″': "''",
  '…': '\\ldots ',
  '⋯': '\\cdots ',
  '⋮': '\\vdots ',
  '⋱': '\\ddots ',
  '∂': '\\partial ',
  '∇': '\\nabla ',
  '√': '\\sqrt ',
  '∫': '\\int ',
  '∬': '\\iint ',
  '∭': '\\iiint ',
  '∮': '\\oint ',
  '∑': '\\sum ',
  '∏': '\\prod ',
  'ℝ': '\\mathbb{R}',
  'ℤ': '\\mathbb{Z}',
  'ℕ': '\\mathbb{N}',
  'ℚ': '\\mathbb{Q}',
  'ℂ': '\\mathbb{C}',
  '−': '-',
  '–': '-',
  '—': '-',
  'α': '\\alpha ',
  'β': '\\beta ',
  'γ': '\\gamma ',
  'δ': '\\delta ',
  'ε': '\\varepsilon ',
  'ϵ': '\\epsilon ',
  'ζ': '\\zeta ',
  'η': '\\eta ',
  'θ': '\\theta ',
  'ϑ': '\\vartheta ',
  'ι': '\\iota ',
  'κ': '\\kappa ',
  'λ': '\\lambda ',
  'μ': '\\mu ',
  'ν': '\\nu ',
  'ξ': '\\xi ',
  'π': '\\pi ',
  'ρ': '\\rho ',
  'σ': '\\sigma ',
  'τ': '\\tau ',
  'υ': '\\upsilon ',
  'φ': '\\varphi ',
  'ϕ': '\\phi ',
  'χ': '\\chi ',
  'ψ': '\\psi ',
  'ω': '\\omega ',
  'Γ': '\\Gamma ',
  'Δ': '\\Delta ',
  'Θ': '\\Theta ',
  'Λ': '\\Lambda ',
  'Ξ': '\\Xi ',
  'Π': '\\Pi ',
  'Σ': '\\Sigma ',
  'Φ': '\\Phi ',
  'Ψ': '\\Psi ',
  'Ω': '\\Omega ',
  '⟨': '\\langle ',
  '⟩': '\\rangle ',
  '⌊': '\\lfloor ',
  '⌋': '\\rfloor ',
  '⌈': '\\lceil ',
  '⌉': '\\rceil ',
};

const NARY_MAP: Record<string, string> = {
  '∫': '\\int',
  '∬': '\\iint',
  '∭': '\\iiint',
  '∮': '\\oint',
  '∑': '\\sum',
  '∏': '\\prod',
  '∐': '\\coprod',
  '⋃': '\\bigcup',
  '⋂': '\\bigcap',
  '⋁': '\\bigvee',
  '⋀': '\\bigwedge',
};

const KNOWN_FUNCS = new Set([
  'sin', 'cos', 'tan', 'cot', 'sec', 'csc',
  'arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh',
  'log', 'ln', 'lg', 'exp', 'lim', 'max', 'min', 'sup', 'inf', 'det', 'gcd', 'deg',
]);

function localName(el: Element): string {
  return el.localName || el.nodeName.split(':').pop() || '';
}

function getDirectChild(el: Element, name: string): Element | null {
  for (let i = 0; i < el.children.length; i++) {
    if (localName(el.children[i]) === name) return el.children[i];
  }
  return null;
}

function getDirectChildren(el: Element, name: string): Element[] {
  const out: Element[] = [];
  for (let i = 0; i < el.children.length; i++) {
    if (localName(el.children[i]) === name) out.push(el.children[i]);
  }
  return out;
}

function getValAttr(el: Element | null): string | null {
  if (!el) return null;
  return (
    el.getAttribute('m:val') ??
    el.getAttribute('w:val') ??
    el.getAttribute('val')
  );
}

function escapeMathText(raw: string, isNormalText: boolean): string {
  if (!raw) return '';
  if (isNormalText) {
    const clean = raw
      .replace(/\\/g, '\\textbackslash ')
      .replace(/([{}%$&_#])/g, '\\$1');
    return `\\text{${clean}}`;
  }

  // Check if entire token is a known standard math function like "sin", "lim", "log"
  const trimmed = raw.trim();
  if (KNOWN_FUNCS.has(trimmed)) {
    return `\\${trimmed} `;
  }

  let out = '';
  for (const ch of raw) {
    if (UNICODE_TO_LATEX[ch]) {
      out += UNICODE_TO_LATEX[ch];
    } else if (ch === '{' || ch === '}' || ch === '%' || ch === '#' || ch === '$') {
      out += `\\${ch}`;
    } else if (ch === '&') {
      out += '\\&';
    } else if (ch === '\\') {
      out += '\\backslash ';
    } else if (ch === '~') {
      out += '\\sim ';
    } else {
      out += ch;
    }
  }
  return out;
}

function formatDelimiter(ch: string | null, defaultCh: string, side: 'left' | 'right'): string {
  const val = ch === null ? defaultCh : ch;
  if (!val) return `\\${side}.`;
  if (val === '{') return `\\${side}\\{`;
  if (val === '}') return `\\${side}\\}`;
  if (val === '|') return `\\${side}|`;
  if (val === '‖' || val === '||') return `\\${side}\\|`;
  if (val === '⟨') return `\\${side}\\langle`;
  if (val === '⟩') return `\\${side}\\rangle`;
  if (val === '⌊') return `\\${side}\\lfloor`;
  if (val === '⌋') return `\\${side}\\rfloor`;
  if (val === '⌈') return `\\${side}\\lceil`;
  if (val === '⌉') return `\\${side}\\rceil`;
  if (['(', ')', '[', ']', '/', '\\'].includes(val)) {
    return val === '\\' ? `\\${side}\\backslash` : `\\${side}${val}`;
  }
  return `\\${side}.`;
}

function convertChildren(el: Element | null): string {
  if (!el) return '';
  let result = '';
  for (let i = 0; i < el.children.length; i++) {
    result += convertNode(el.children[i]);
  }
  return result;
}

function convertNode(el: Element): string {
  const name = localName(el);

  switch (name) {
    case 'oMathPara': {
      const maths = getDirectChildren(el, 'oMath');
      if (maths.length <= 1) return convertChildren(el);
      return `\\begin{aligned}${maths.map((m) => convertNode(m)).join(' \\\\ ')}\\end{aligned}`;
    }

    case 'oMath':
    case 'e':
    case 'num':
    case 'den':
    case 'sup':
    case 'sub':
    case 'deg':
    case 'lim':
    case 'fName':
    case 'box':
    case 'phant':
      return convertChildren(el);

    case 'oMathParaPr':
    case 'rPr':
    case 'fPr':
    case 'radPr':
    case 'sSupPr':
    case 'sSubPr':
    case 'sSubSupPr':
    case 'sPrePr':
    case 'naryPr':
    case 'dPr':
    case 'mPr':
    case 'eqArrPr':
    case 'accPr':
    case 'barPr':
    case 'funcPr':
    case 'limLowPr':
    case 'limUppPr':
    case 'groupChrPr':
    case 'borderBoxPr':
    case 'ctrlPr':
      return '';

    case 'r': {
      const rPr = getDirectChild(el, 'rPr');
      const isNor = Boolean(rPr && getDirectChild(rPr, 'nor'));
      const tNodes = getDirectChildren(el, 't');
      if (tNodes.length === 0) return convertChildren(el);
      const text = tNodes.map((t) => t.textContent ?? '').join('');
      return escapeMathText(text, isNor);
    }

    case 't':
      return escapeMathText(el.textContent ?? '', false);

    case 'f': {
      const fPr = getDirectChild(el, 'fPr');
      const type = getValAttr(fPr ? getDirectChild(fPr, 'type') : null) || 'bar';
      const num = convertChildren(getDirectChild(el, 'num')).trim();
      const den = convertChildren(getDirectChild(el, 'den')).trim();
      if (type === 'noBar') return `\\binom{${num}}{${den}}`;
      if (type === 'lin' || type === 'skw') return `{${num}}/{${den}}`;
      return `\\dfrac{${num}}{${den}}`;
    }

    case 'rad': {
      const radPr = getDirectChild(el, 'radPr');
      const degHide = getValAttr(radPr ? getDirectChild(radPr, 'degHide') : null);
      const deg = convertChildren(getDirectChild(el, 'deg')).trim();
      const body = convertChildren(getDirectChild(el, 'e')).trim();
      if (deg && degHide !== '1' && degHide !== 'on' && degHide !== 'true') {
        return `\\sqrt[${deg}]{${body}}`;
      }
      return `\\sqrt{${body}}`;
    }

    case 'sSup': {
      const base = convertChildren(getDirectChild(el, 'e')).trim();
      const sup = convertChildren(getDirectChild(el, 'sup')).trim();
      return `{${base}}^{${sup}}`;
    }

    case 'sSub': {
      const base = convertChildren(getDirectChild(el, 'e')).trim();
      const sub = convertChildren(getDirectChild(el, 'sub')).trim();
      return `{${base}}_{${sub}}`;
    }

    case 'sSubSup': {
      const base = convertChildren(getDirectChild(el, 'e')).trim();
      const sub = convertChildren(getDirectChild(el, 'sub')).trim();
      const sup = convertChildren(getDirectChild(el, 'sup')).trim();
      return `{${base}}_{${sub}}^{${sup}}`;
    }

    case 'sPre': {
      const base = convertChildren(getDirectChild(el, 'e')).trim();
      const sub = convertChildren(getDirectChild(el, 'sub')).trim();
      const sup = convertChildren(getDirectChild(el, 'sup')).trim();
      return `{}_{${sub}}^{${sup}}{${base}}`;
    }

    case 'nary': {
      const naryPr = getDirectChild(el, 'naryPr');
      const chr = getValAttr(naryPr ? getDirectChild(naryPr, 'chr') : null) || '∫';
      const op = NARY_MAP[chr] || '\\int';
      const subHide = getValAttr(naryPr ? getDirectChild(naryPr, 'subHide') : null);
      const supHide = getValAttr(naryPr ? getDirectChild(naryPr, 'supHide') : null);
      const sub = convertChildren(getDirectChild(el, 'sub')).trim();
      const sup = convertChildren(getDirectChild(el, 'sup')).trim();
      const body = convertChildren(getDirectChild(el, 'e')).trim();

      let out = op;
      if (sub && subHide !== '1') out += `_{${sub}}`;
      if (sup && supHide !== '1') out += `^{${sup}}`;
      return `${out} ${body}`;
    }

    case 'd': {
      const dPr = getDirectChild(el, 'dPr');
      const begEl = dPr ? getDirectChild(dPr, 'begChr') : null;
      const endEl = dPr ? getDirectChild(dPr, 'endChr') : null;
      const sepEl = dPr ? getDirectChild(dPr, 'sepChr') : null;

      const begChr = begEl ? getValAttr(begEl) ?? '' : '(';
      const endChr = endEl ? getValAttr(endEl) ?? '' : ')';
      const sepChr = sepEl ? getValAttr(sepEl) ?? ',' : ',';

      const items = getDirectChildren(el, 'e').map((eNode) => convertNode(eNode).trim());
      const left = formatDelimiter(begChr, '(', 'left');
      const right = formatDelimiter(endChr, ')', 'right');
      return `${left}${items.join(sepChr + ' ')}${right}`;
    }

    case 'eqArr': {
      const rows = getDirectChildren(el, 'e').map((eNode) => convertNode(eNode).trim());
      return `\\begin{aligned}${rows.join(' \\\\ ')}\\end{aligned}`;
    }

    case 'm': {
      const rows = getDirectChildren(el, 'mr').map((mr) =>
        getDirectChildren(mr, 'e')
          .map((cell) => convertNode(cell).trim())
          .join(' & ')
      );
      return `\\begin{matrix}${rows.join(' \\\\ ')}\\end{matrix}`;
    }

    case 'acc': {
      const accPr = getDirectChild(el, 'accPr');
      const chr = getValAttr(accPr ? getDirectChild(accPr, 'chr') : null) || '\u0302';
      const body = convertChildren(getDirectChild(el, 'e')).trim();
      const multi = body.replace(/\\[a-zA-Z]+/g, 'x').replace(/[\s{}]/g, '').length > 1;
      if (chr === '\u20D7' || chr === '→' || chr === '\u20D1') {
        return multi ? `\\overrightarrow{${body}}` : `\\vec{${body}}`;
      }
      if (chr === '\u20D6' || chr === '←') {
        return `\\overleftarrow{${body}}`;
      }
      if (chr === '\u0304' || chr === '¯' || chr === '-') {
        return `\\overline{${body}}`;
      }
      if (chr === '\u0303' || chr === '~') {
        return multi ? `\\widetilde{${body}}` : `\\tilde{${body}}`;
      }
      if (chr === '\u0307' || chr === '.') {
        return `\\dot{${body}}`;
      }
      if (chr === '\u0308') {
        return `\\ddot{${body}}`;
      }
      // Default: hat (angle / góc ABC)
      return multi ? `\\widehat{${body}}` : `\\hat{${body}}`;
    }

    case 'bar': {
      const barPr = getDirectChild(el, 'barPr');
      const pos = getValAttr(barPr ? getDirectChild(barPr, 'pos') : null) || 'top';
      const body = convertChildren(getDirectChild(el, 'e')).trim();
      return pos === 'bot' ? `\\underline{${body}}` : `\\overline{${body}}`;
    }

    case 'func': {
      const fName = convertChildren(getDirectChild(el, 'fName')).trim();
      const body = convertChildren(getDirectChild(el, 'e')).trim();
      return `${fName} ${body}`;
    }

    case 'limLow': {
      const base = convertChildren(getDirectChild(el, 'e')).trim();
      const lim = convertChildren(getDirectChild(el, 'lim')).trim();
      if (base === '\\lim' || base === 'lim') {
        return `\\lim_{${lim}}`;
      }
      return `\\mathop{${base}}\\limits_{${lim}}`;
    }

    case 'limUpp': {
      const base = convertChildren(getDirectChild(el, 'e')).trim();
      const lim = convertChildren(getDirectChild(el, 'lim')).trim();
      return `\\mathop{${base}}\\limits^{${lim}}`;
    }

    case 'groupChr': {
      const gPr = getDirectChild(el, 'groupChrPr');
      const pos = getValAttr(gPr ? getDirectChild(gPr, 'pos') : null) || 'bot';
      const body = convertChildren(getDirectChild(el, 'e')).trim();
      return pos === 'top' ? `\\overbrace{${body}}` : `\\underbrace{${body}}`;
    }

    case 'borderBox': {
      const body = convertChildren(getDirectChild(el, 'e')).trim();
      return `\\boxed{${body}}`;
    }

    default:
      return convertChildren(el);
  }
}

export function ommlElementToLatex(el: Element): string {
  return convertNode(el)
    .replace(/\s+/g, ' ')
    .trim();
}
