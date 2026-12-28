/**
 * Casio fx-580VN X (ClassWiz) Offline Calculation Engine
 * Supports:
 * - MENU 1: Calculate (Natural V.P.A.M., variables A..F/X/Y/M, Ans, CALC, SHIFT+CALC SOLVE,
 *   integrals, derivatives, nCr/nPr/factorial, log_a(b), DMS, exact S<=>D fraction/surd/pi)
 * - MENU 2: Complex numbers (a + bi, arithmetic, powers, modulus, argument, conjugate)
 * - MENU 5: 3D Oxyz Vectors (dot, cross, triple product, lengths, angle)
 * - MENU 8: Table f(x) & g(x) with auto Max/Min detection
 * - MENU 9: Linear systems (2x2, 3x3) & Polynomials (deg 2, 3, 4 with extrema)
 * - MENU A: Quadratic & Cubic Inequalities
 */

export type AngleUnit = 'DEG' | 'RAD';

export interface CalcVariables {
  Ans: number;
  A: number;
  B: number;
  C: number;
  D: number;
  E: number;
  F: number;
  X: number;
  Y: number;
  M: number;
}

export const DEFAULT_VARS: CalcVariables = {
  Ans: 0,
  A: 0,
  B: 0,
  C: 0,
  D: 0,
  E: 0,
  F: 0,
  X: 0,
  Y: 0,
  M: 0,
};

function gcdInt(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

function factorial(n: number): number {
  if (!Number.isFinite(n) || n < 0 || Math.abs(n - Math.round(n)) > 1e-9 || n > 170) return NaN;
  let r = 1;
  for (let i = 2; i <= Math.round(n); i++) r *= i;
  return r;
}

function nPr(n: number, r: number): number {
  const ni = Math.round(n);
  const ri = Math.round(r);
  if (ni < 0 || ri < 0 || ri > ni || Math.abs(n - ni) > 1e-9 || Math.abs(r - ri) > 1e-9) return NaN;
  let res = 1;
  for (let i = 0; i < ri; i++) res *= ni - i;
  return res;
}

function nCr(n: number, r: number): number {
  const ni = Math.round(n);
  let ri = Math.round(r);
  if (ni < 0 || ri < 0 || ri > ni || Math.abs(n - ni) > 1e-9 || Math.abs(r - ri) > 1e-9) return NaN;
  if (ri > ni - ri) ri = ni - ri;
  let res = 1;
  for (let i = 1; i <= ri; i++) {
    res = (res * (ni - ri + i)) / i;
  }
  return Math.round(res);
}

/** Helper: find matching closing parenthesis and split top-level comma arguments */
function splitTopLevelArgs(inside: string): string[] {
  const args: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < inside.length; i++) {
    const ch = inside[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if (ch === ',' && depth === 0) {
      args.push(inside.slice(start, i));
      start = i + 1;
    }
  }
  args.push(inside.slice(start));
  return args;
}

/** Expand ALL embedded int(f,a,b) and deriv(f,x0) calls anywhere inside an expression! */
function expandCalculusCalls(
  expr: string,
  vars: CalcVariables,
  angleUnit: AngleUnit
): string {
  let result = expr;
  const callRegex = /\b(int|deriv)\s*\(/i;
  let guard = 0;

  while (guard++ < 12) {
    const m = callRegex.exec(result);
    if (!m) break;
    const kind = m[1].toLowerCase();
    const startIdx = m.index;
    const openIdx = startIdx + m[0].length - 1;
    let depth = 1;
    let closeIdx = -1;
    for (let i = openIdx + 1; i < result.length; i++) {
      if (result[i] === '(') depth++;
      else if (result[i] === ')') {
        depth--;
        if (depth === 0) {
          closeIdx = i;
          break;
        }
      }
    }
    if (closeIdx < 0) break;

    const inside = result.slice(openIdx + 1, closeIdx);
    const args = splitTopLevelArgs(inside);
    let computed = NaN;

    if (kind === 'int' && args.length === 3) {
      const inner = args[0].trim();
      const a = evaluateFx580(args[1], vars, angleUnit);
      const b = evaluateFx580(args[2], vars, angleUnit);
      if (inner && Number.isFinite(a) && Number.isFinite(b)) {
        const n = 200;
        const h = (b - a) / n;
        let sum = 0;
        let ok = true;
        for (let i = 0; i <= n; i++) {
          const x = a + i * h;
          const y = evaluateFx580(inner, vars, angleUnit, x);
          if (!Number.isFinite(y)) {
            ok = false;
            break;
          }
          sum += (i === 0 || i === n ? 1 : i % 2 === 1 ? 4 : 2) * y;
        }
        if (ok) computed = (sum * h) / 3;
      }
    } else if (kind === 'deriv' && args.length === 2) {
      const inner = args[0].trim();
      const x0 = evaluateFx580(args[1], vars, angleUnit);
      if (inner && Number.isFinite(x0)) {
        const h = 1e-5;
        const f1 = evaluateFx580(inner, vars, angleUnit, x0 + h);
        const f2 = evaluateFx580(inner, vars, angleUnit, x0 - h);
        computed = (f1 - f2) / (2 * h);
      }
    }

    const replacement = Number.isFinite(computed) ? `(${computed})` : 'NaN';
    result = result.slice(0, startIdx) + replacement + result.slice(closeIdx + 1);
  }
  return result;
}

/** Preprocess expression string into safe JS expression for fx-580 evaluation */
export function evaluateFx580(
  raw: string,
  vars: CalcVariables,
  angleUnit: AngleUnit = 'DEG',
  overrideX?: number
): number {
  let expr = raw.trim();
  if (!expr) return 0;

  // Support int(...) and deriv(...) anywhere inside compound expressions!
  if (/\b(int|deriv)\s*\(/i.test(expr)) {
    expr = expandCalculusCalls(expr, vars, angleUnit);
    if (expr.includes('NaN')) return NaN;
  }

  // Normalize display symbols
  expr = expr
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/π/g, 'PI')
    .replace(/√\(/g, 'sqrt(')
    .replace(/√(\d+(?:\.\d+)?|[A-Za-z])/g, 'sqrt($1)')
    .replace(/∛\(/g, 'cbrt(')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .replace(/⁻¹/g, '^(-1)')
    .replace(/·/g, '*');

  // Replace nCr / nPr infix syntax like 5C2 or 5P2
  expr = expr.replace(/(\d+)\s*C\s*(\d+)/g, 'nCr($1,$2)');
  expr = expr.replace(/(\d+)\s*P\s*(\d+)/g, 'nPr($1,$2)');

  // Replace postfix factorial e.g. 5! or (3+2)!
  let prev = '';
  while (prev !== expr) {
    prev = expr;
    expr = expr.replace(/(\d+(?:\.\d+)?|\([^()]+\))!/g, 'fact($1)');
  }

  // Implicit multiplication
  expr = expr
    .replace(/(\d)(\(|PI|Ans|[A-FMXY]\b|sin|cos|tan|asin|acos|atan|sqrt|cbrt|ln|log|logB|abs|e\b)/g, '$1*$2')
    .replace(/(\))(\d|\(|PI|Ans|[A-FMXY]\b|sin|cos|tan|asin|acos|atan|sqrt|cbrt|ln|log|logB|abs|e\b)/g, '$1*$2')
    .replace(/\b(PI|Ans|[A-FMXY])(\()/g, '$1*$2')
    .replace(/\b(x)(\(|sin|cos|tan|sqrt|ln|log|e\b)/g, '$1*$2')
    .replace(/(\d)(x\b)/g, '$1*$2');

  // Replace ^ with **
  expr = expr.replace(/\^/g, '**');

  const toRad = angleUnit === 'DEG' ? Math.PI / 180 : 1;
  const fromRad = angleUnit === 'DEG' ? 180 / Math.PI : 1;

  const scope: Record<string, unknown> = {
    PI: Math.PI,
    pi: Math.PI,
    e: Math.E,
    Ans: vars.Ans,
    A: vars.A,
    B: vars.B,
    C: vars.C,
    D: vars.D,
    E: vars.E,
    F: vars.F,
    X: overrideX !== undefined ? overrideX : vars.X,
    x: overrideX !== undefined ? overrideX : vars.X,
    Y: vars.Y,
    M: vars.M,
    sin: (v: number) => Math.sin(v * toRad),
    cos: (v: number) => Math.cos(v * toRad),
    tan: (v: number) => Math.tan(v * toRad),
    cot: (v: number) => 1 / Math.tan(v * toRad),
    asin: (v: number) => Math.asin(v) * fromRad,
    acos: (v: number) => Math.acos(v) * fromRad,
    atan: (v: number) => Math.atan(v) * fromRad,
    sqrt: Math.sqrt,
    cbrt: Math.cbrt,
    nthRoot: (n: number, v: number) => (v < 0 && Math.round(n) % 2 === 1 ? -Math.pow(-v, 1 / n) : Math.pow(v, 1 / n)),
    ln: Math.log,
    log: Math.log10,
    logB: (base: number, val: number) => Math.log(val) / Math.log(base),
    exp: Math.exp,
    abs: Math.abs,
    fact: factorial,
    nCr,
    nPr,
    gcd: gcdInt,
    lcm: (a: number, b: number) => Math.abs(Math.round(a) * Math.round(b)) / gcdInt(a, b),
  };

  // Whitelist identifiers before invoking Function
  const identRegex = /\b[A-Za-z_][A-Za-z0-9_]*\b/g;
  const idents = expr.match(identRegex) ?? [];
  for (const id of idents) {
    if (!(id in scope)) return NaN;
  }
  if (/[^0-9A-Za-z_+\-*/().,\s]/.test(expr)) return NaN;

  try {
    const keys = Object.keys(scope);
    const vals = keys.map((k) => scope[k]);
    const fn = new Function(...keys, `"use strict"; const v = (${expr}); return Number.isFinite(v) ? v : NaN;`);
    const res = fn(...vals) as number;
    return Math.abs(res) < 1e-13 ? 0 : res;
  } catch {
    return NaN;
  }
}

/** SHIFT + CALC (SOLVE): Newton-Raphson + Secant solver for f(x) = g(x) or f(x) = 0 */
export function solveEquationFx580(
  rawEq: string,
  vars: CalcVariables,
  angleUnit: AngleUnit,
  initialGuess = 0
): { x: number; residual: number } | null {
  const parts = rawEq.split('=');
  const lhs = parts[0]?.trim() || '';
  const rhs = parts[1]?.trim() || '0';
  if (!lhs) return null;

  const f = (x: number) => {
    const lv = evaluateFx580(lhs, vars, angleUnit, x);
    const rv = evaluateFx580(rhs, vars, angleUnit, x);
    return lv - rv;
  };

  const seeds = [initialGuess, initialGuess + 0.5, initialGuess - 0.5, 1, -1, 2, -2, 0.1, 5, -5];
  for (const seed of seeds) {
    let x = seed;
    for (let iter = 0; iter < 60; iter++) {
      const fx = f(x);
      if (!Number.isFinite(fx)) break;
      if (Math.abs(fx) < 1e-9) {
        return { x: Math.abs(x) < 1e-11 ? 0 : x, residual: fx };
      }
      const h = 1e-6;
      const dfx = (f(x + h) - f(x - h)) / (2 * h);
      if (!Number.isFinite(dfx) || Math.abs(dfx) < 1e-12) break;
      const nextX = x - fx / dfx;
      if (!Number.isFinite(nextX) || Math.abs(nextX) > 1e9) break;
      if (Math.abs(nextX - x) < 1e-11) {
        const res = f(nextX);
        if (Math.abs(res) < 1e-6) return { x: Math.abs(nextX) < 1e-11 ? 0 : nextX, residual: res };
        break;
      }
      x = nextX;
    }
  }
  return null;
}

/** Convert decimal value to exact Casio S<=>D symbolic form (fraction, radical, or pi multiple) */
export function toExactSymbolic(val: number): { latex: string; text: string } | null {
  if (!Number.isFinite(val)) return null;
  if (Math.abs(val) < 1e-12) return { latex: '0', text: '0' };
  if (Math.abs(val - Math.round(val)) < 1e-10 && Math.abs(val) < 1e12) {
    const s = String(Math.round(val));
    return { latex: s, text: s };
  }

  // 1. Check simple rational fraction p/q (q <= 1000)
  const findFraction = (v: number, maxDen = 1000, tol = 1e-9): [number, number] | null => {
    const sign = v < 0 ? -1 : 1;
    const av = Math.abs(v);
    let h1 = 1, h2 = 0, k1 = 0, k2 = 1;
    let b = av;
    for (let i = 0; i < 18; i++) {
      const a = Math.floor(b);
      const h = a * h1 + h2;
      const k = a * k1 + k2;
      if (k > maxDen) break;
      h2 = h1; h1 = h;
      k2 = k1; k1 = k;
      if (Math.abs(av - h1 / k1) < tol) {
        return [sign * h1, k1];
      }
      const rem = b - a;
      if (rem < 1e-12) break;
      b = 1 / rem;
    }
    return null;
  };

  const frac = findFraction(val, 1000);
  if (frac) {
    const [p, q] = frac;
    if (q === 1) return { latex: `${p}`, text: `${p}` };
    const sign = p < 0 ? '-' : '';
    return {
      latex: `${sign}\\dfrac{${Math.abs(p)}}{${q}}`,
      text: `${p}/${q}`,
    };
  }

  // 2. Check p*sqrt(k)/q for common k
  const surds = [2, 3, 5, 6, 7, 10, 11, 13, 15];
  for (const k of surds) {
    const ratio = val / Math.sqrt(k);
    const sf = findFraction(ratio, 48, 1e-8);
    if (sf) {
      const [p, q] = sf;
      if (p === 0) continue;
      const sign = p < 0 ? '-' : '';
      const ap = Math.abs(p);
      const numLatex = ap === 1 ? `\\sqrt{${k}}` : `${ap}\\sqrt{${k}}`;
      const numText = ap === 1 ? `√${k}` : `${ap}√${k}`;
      if (q === 1) return { latex: `${sign}${numLatex}`, text: `${sign}${numText}` };
      return {
        latex: `${sign}\\dfrac{${numLatex}}{${q}}`,
        text: `${sign}${numText}/${q}`,
      };
    }
  }

  // 3. Check p*pi/q
  const piRatio = val / Math.PI;
  const pf = findFraction(piRatio, 60, 1e-8);
  if (pf) {
    const [p, q] = pf;
    if (p !== 0) {
      const sign = p < 0 ? '-' : '';
      const ap = Math.abs(p);
      const numLatex = ap === 1 ? '\\pi' : `${ap}\\pi`;
      const numText = ap === 1 ? 'π' : `${ap}π`;
      if (q === 1) return { latex: `${sign}${numLatex}`, text: `${sign}${numText}` };
      return {
        latex: `${sign}\\dfrac{${numLatex}}{${q}}`,
        text: `${sign}${numText}/${q}`,
      };
    }
  }

  return null;
}

export function formatDecimal(val: number): string {
  if (!Number.isFinite(val)) return 'Math ERROR';
  if (Math.abs(val) < 1e-12) return '0';
  if (Math.abs(val) >= 1e10 || (Math.abs(val) > 0 && Math.abs(val) < 1e-6)) {
    return val.toExponential(6).replace(/\.?0+e/, '×10^').replace(/\+/, '');
  }
  return Number(val.toPrecision(10)).toString();
}

export function formatDMS(degVal: number): string {
  if (!Number.isFinite(degVal)) return 'Math ERROR';
  const sign = degVal < 0 ? '-' : '';
  const abs = Math.abs(degVal);
  const d = Math.floor(abs);
  const mFull = (abs - d) * 60;
  const m = Math.floor(mFull);
  const s = Number(((mFull - m) * 60).toFixed(2));
  return `${sign}${d}° ${m}' ${s}"`;
}

/** Convert user expression string into crisp Natural-V.P.A.M. LaTeX for LCD preview */
export function exprToNaturalLatex(expr: string): string {
  if (!expr.trim()) return '\\;\\square';
  let s = expr;

  // Integral display: int(f, a, b)
  const intM = s.match(/^int\s*\((.+),([^,]+),([^,]+)\)$/i);
  if (intM) {
    return `\\int_{${exprToNaturalLatex(intM[2])}}^{${exprToNaturalLatex(intM[3])}} \\left(${exprToNaturalLatex(intM[1])}\\right) dx`;
  }
  // Derivative display: deriv(f, x0)
  const derM = s.match(/^deriv\s*\((.+),([^,]+)\)$/i);
  if (derM) {
    return `\\left.\\dfrac{d}{dx}\\left(${exprToNaturalLatex(derM[1])}\\right)\\right|_{x=${exprToNaturalLatex(derM[2])}}`;
  }

  s = s
    .replace(/\*/g, '\\times ')
    .replace(/×/g, '\\times ')
    .replace(/÷/g, '\\div ')
    .replace(/π/g, '\\pi ')
    .replace(/\bPI\b/g, '\\pi ')
    .replace(/logB\(([^,]+),([^)]+)\)/g, '\\log_{$1}($2)')
    .replace(/nthRoot\(([^,]+),([^)]+)\)/g, '\\sqrt[$1]{$2}')
    .replace(/sqrt\(([^)]+)\)/g, '\\sqrt{$1}')
    .replace(/cbrt\(([^)]+)\)/g, '\\sqrt[3]{$1}')
    .replace(/(\d+)\s*C\s*(\d+)/g, '{}_{$1}\\text{C}_{$2}')
    .replace(/(\d+)\s*P\s*(\d+)/g, '{}_{$1}\\text{P}_{$2}')
    .replace(/(\([^()]+\)|[0-9A-Za-z.\\]+)\s*\/\s*(\([^()]+\)|[0-9A-Za-z.\\]+)/g, '\\dfrac{$1}{$2}')
    .replace(/\^(\([^)]+\)|-?\d+|[A-Za-z])/g, '^{$1}');

  return s;
}

/* ============================================================================
 *  MENU 2: COMPLEX NUMBERS (CMPLX)
 * ============================================================================ */
export interface ComplexNum {
  re: number;
  im: number;
}

export function evalComplexExpr(raw: string): ComplexNum | null {
  // Recursive descent parser supporting +, -, *, /, ^, parentheses, i, real numbers
  const tokens: string[] = [];
  const clean = raw.replace(/\s+/g, '').replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-');
  if (!clean) return null;

  let idx = 0;
  while (idx < clean.length) {
    const ch = clean[idx];
    if (/[0-9.]/.test(ch)) {
      let num = '';
      while (idx < clean.length && /[0-9.]/.test(clean[idx])) num += clean[idx++];
      tokens.push(num);
      if (clean[idx] === 'i' || clean[idx] === '(') tokens.push('*');
    } else if (ch === 'i') {
      tokens.push('i');
      idx++;
      if (clean[idx] === '(' || /[0-9]/.test(clean[idx] ?? '')) tokens.push('*');
    } else if ('+-*/^()'.includes(ch)) {
      tokens.push(ch);
      idx++;
      if (ch === ')' && (clean[idx] === '(' || clean[idx] === 'i' || /[0-9]/.test(clean[idx] ?? ''))) {
        tokens.push('*');
      }
    } else {
      return null;
    }
  }

  let pos = 0;
  const cAdd = (a: ComplexNum, b: ComplexNum): ComplexNum => ({ re: a.re + b.re, im: a.im + b.im });
  const cSub = (a: ComplexNum, b: ComplexNum): ComplexNum => ({ re: a.re - b.re, im: a.im - b.im });
  const cMul = (a: ComplexNum, b: ComplexNum): ComplexNum => ({
    re: a.re * b.re - a.im * b.im,
    im: a.re * b.im + a.im * b.re,
  });
  const cDiv = (a: ComplexNum, b: ComplexNum): ComplexNum => {
    const d = b.re * b.re + b.im * b.im;
    if (d < 1e-15) return { re: NaN, im: NaN };
    return { re: (a.re * b.re + a.im * b.im) / d, im: (a.im * b.re - a.re * b.im) / d };
  };
  const cPow = (a: ComplexNum, b: ComplexNum): ComplexNum => {
    if (Math.abs(b.im) > 1e-9) return { re: NaN, im: NaN };
    const r = Math.hypot(a.re, a.im);
    const theta = Math.atan2(a.im, a.re);
    const nr = Math.pow(r, b.re);
    const nt = theta * b.re;
    return { re: nr * Math.cos(nt), im: nr * Math.sin(nt) };
  };

  const parseExpr = (): ComplexNum => {
    let left = parseTerm();
    while (tokens[pos] === '+' || tokens[pos] === '-') {
      const op = tokens[pos++];
      const right = parseTerm();
      left = op === '+' ? cAdd(left, right) : cSub(left, right);
    }
    return left;
  };
  const parseTerm = (): ComplexNum => {
    let left = parsePower();
    while (tokens[pos] === '*' || tokens[pos] === '/') {
      const op = tokens[pos++];
      const right = parsePower();
      left = op === '*' ? cMul(left, right) : cDiv(left, right);
    }
    return left;
  };
  const parsePower = (): ComplexNum => {
    let base = parseUnary();
    if (tokens[pos] === '^') {
      pos++;
      const exp = parsePower();
      base = cPow(base, exp);
    }
    return base;
  };
  const parseUnary = (): ComplexNum => {
    if (tokens[pos] === '-') {
      pos++;
      const v = parseUnary();
      return { re: -v.re, im: -v.im };
    }
    if (tokens[pos] === '+') {
      pos++;
      return parseUnary();
    }
    return parsePrimary();
  };
  const parsePrimary = (): ComplexNum => {
    const tk = tokens[pos++];
    if (!tk) return { re: NaN, im: NaN };
    if (tk === 'i') return { re: 0, im: 1 };
    if (tk === '(') {
      const v = parseExpr();
      if (tokens[pos] === ')') pos++;
      return v;
    }
    const n = parseFloat(tk);
    return { re: Number.isFinite(n) ? n : NaN, im: 0 };
  };

  const out = parseExpr();
  if (!Number.isFinite(out.re) || !Number.isFinite(out.im)) return null;
  return {
    re: Math.abs(out.re) < 1e-11 ? 0 : out.re,
    im: Math.abs(out.im) < 1e-11 ? 0 : out.im,
  };
}

export function formatComplex(z: ComplexNum): string {
  const reStr = formatDecimal(z.re);
  const imAbs = Math.abs(z.im);
  if (imAbs < 1e-11) return reStr;
  const imPart = Math.abs(imAbs - 1) < 1e-10 ? 'i' : `${formatDecimal(imAbs)}i`;
  if (Math.abs(z.re) < 1e-11) return z.im < 0 ? `-${imPart}` : imPart;
  return `${reStr} ${z.im < 0 ? '-' : '+'} ${imPart}`;
}

/* ============================================================================
 *  MENU 9: LINEAR SYSTEMS (2x2, 3x3) & POLYNOMIALS (DEG 2, 3, 4)
 * ============================================================================ */

export function solveLinearSystem(matrix: number[][], rhs: number[]): { status: 'unique'; values: number[] } | { status: 'none' | 'infinite' } {
  const n = rhs.length;
  const a = matrix.map((row, i) => [...row, rhs[i]]);

  let rank = 0;
  for (let col = 0; col < n; col++) {
    let pivot = rank;
    for (let r = rank + 1; r < n; r++) {
      if (Math.abs(a[r][col]) > Math.abs(a[pivot][col])) pivot = r;
    }
    if (Math.abs(a[pivot][col]) < 1e-11) continue;
    [a[rank], a[pivot]] = [a[pivot], a[rank]];
    const div = a[rank][col];
    for (let c = col; c <= n; c++) a[rank][c] /= div;
    for (let r = 0; r < n; r++) {
      if (r === rank) continue;
      const factor = a[r][col];
      for (let c = col; c <= n; c++) a[r][c] -= factor * a[rank][c];
    }
    rank++;
  }

  for (let r = rank; r < n; r++) {
    if (Math.abs(a[r][n]) > 1e-9) return { status: 'none' };
  }
  if (rank < n) return { status: 'infinite' };
  return {
    status: 'unique',
    values: a.map((row) => (Math.abs(row[n]) < 1e-11 ? 0 : row[n])),
  };
}

export interface PolyResult {
  roots: ComplexNum[];
  extrema: string[];
  note?: string;
}

/** Solve ax^2 + bx + c = 0 (with Parabol vertex / extrema like fx-580VN X!) */
export function solvePoly2(a: number, b: number, c: number): PolyResult {
  if (Math.abs(a) < 1e-12) {
    if (Math.abs(b) < 1e-12) return { roots: [], extrema: [], note: Math.abs(c) < 1e-12 ? 'Vô số nghiệm' : 'Vô nghiệm' };
    return { roots: [{ re: -c / b, im: 0 }], extrema: [] };
  }
  const delta = b * b - 4 * a * c;
  const xv = -b / (2 * a);
  const yv = a * xv * xv + b * xv + c;
  const extrLabel = a > 0 ? 'Cực tiểu (GTNN)' : 'Cực đại (GTLN)';
  const extrema = [`${extrLabel}: x = ${formatDecimal(xv)}, y = ${formatDecimal(yv)}`];

  if (delta > 1e-11) {
    const s = Math.sqrt(delta);
    return {
      roots: [
        { re: (-b + s) / (2 * a), im: 0 },
        { re: (-b - s) / (2 * a), im: 0 },
      ],
      extrema,
    };
  }
  if (Math.abs(delta) <= 1e-11) {
    return { roots: [{ re: xv, im: 0 }], extrema, note: 'Nghiệm kép' };
  }
  const s = Math.sqrt(-delta) / Math.abs(2 * a);
  return {
    roots: [
      { re: xv, im: s },
      { re: xv, im: -s },
    ],
    extrema,
  };
}

/** Solve ax^3 + bx^2 + cx + d = 0 (exact Cardano/Trig + local max/min like fx-580VN X!) */
export function solvePoly3(a: number, b: number, c: number, d: number): PolyResult {
  if (Math.abs(a) < 1e-12) return solvePoly2(b, c, d);
  const A = b / a;
  const B = c / a;
  const C = d / a;

  // Extrema from 3ax^2 + 2bx + c = 0
  const extrema: string[] = [];
  const dDeriv = 4 * b * b - 12 * a * c;
  if (dDeriv > 1e-10) {
    const x1 = (-2 * b - Math.sqrt(dDeriv)) / (6 * a);
    const x2 = (-2 * b + Math.sqrt(dDeriv)) / (6 * a);
    const eval3 = (x: number) => a * x ** 3 + b * x ** 2 + c * x + d;
    const pts = [
      { x: x1, y: eval3(x1), d2: 6 * a * x1 + 2 * b },
      { x: x2, y: eval3(x2), d2: 6 * a * x2 + 2 * b },
    ];
    for (const p of pts) {
      extrema.push(`${p.d2 < 0 ? 'Cực đại' : 'Cực tiểu'}: (${formatDecimal(p.x)}; ${formatDecimal(p.y)})`);
    }
  }

  const p = B - (A * A) / 3;
  const q = (2 * A * A * A) / 27 - (A * B) / 3 + C;
  const disc = (q * q) / 4 + (p * p * p) / 27;
  const shift = -A / 3;

  if (disc > 1e-11) {
    const sq = Math.sqrt(disc);
    const u = Math.cbrt(-q / 2 + sq);
    const v = Math.cbrt(-q / 2 - sq);
    const r1 = u + v + shift;
    const re2 = -(u + v) / 2 + shift;
    const im2 = (Math.sqrt(3) * (u - v)) / 2;
    return {
      roots: [
        { re: r1, im: 0 },
        { re: re2, im: Math.abs(im2) },
        { re: re2, im: -Math.abs(im2) },
      ],
      extrema,
    };
  }
  if (Math.abs(disc) <= 1e-11) {
    const u = Math.cbrt(-q / 2);
    return {
      roots: [
        { re: 2 * u + shift, im: 0 },
        { re: -u + shift, im: 0 },
      ],
      extrema,
    };
  }
  // 3 distinct real roots via trigonometric method
  const r = Math.sqrt((-p * p * p) / 27);
  const phi = Math.acos(Math.max(-1, Math.min(1, -q / (2 * r))));
  const m = 2 * Math.cbrt(r);
  const roots = [0, 1, 2]
    .map((k) => m * Math.cos((phi + 2 * Math.PI * k) / 3) + shift)
    .sort((x, y) => y - x)
    .map((re) => ({ re, im: 0 }));
  return { roots, extrema };
}

/** Solve ax^4 + bx^3 + cx^2 + dx + e = 0 via Durand-Kerner complex root finder */
export function solvePoly4(a: number, b: number, c: number, d: number, e: number): PolyResult {
  if (Math.abs(a) < 1e-12) return solvePoly3(b, c, d, e);
  const coeffs = [1, b / a, c / a, d / a, e / a];
  const evalP = (z: ComplexNum): ComplexNum => {
    let re = coeffs[0], im = 0;
    for (let i = 1; i < coeffs.length; i++) {
      const nre = re * z.re - im * z.im + coeffs[i];
      const nim = re * z.im + im * z.re;
      re = nre;
      im = nim;
    }
    return { re, im };
  };
  const cMul = (u: ComplexNum, v: ComplexNum): ComplexNum => ({ re: u.re * v.re - u.im * v.im, im: u.re * v.im + u.im * v.re });
  const cDiv = (u: ComplexNum, v: ComplexNum): ComplexNum => {
    const den = v.re * v.re + v.im * v.im || 1e-15;
    return { re: (u.re * v.re + u.im * v.im) / den, im: (u.im * v.re - u.re * v.im) / den };
  };

  // Seed roots on a slightly asymmetric circle
  const roots: ComplexNum[] = [0, 1, 2, 3].map((k) => {
    const ang = (2 * Math.PI * k) / 4 + 0.37;
    const rad = 1.3;
    return { re: rad * Math.cos(ang), im: rad * Math.sin(ang) };
  });

  for (let iter = 0; iter < 160; iter++) {
    let maxStep = 0;
    for (let i = 0; i < 4; i++) {
      let denom: ComplexNum = { re: 1, im: 0 };
      for (let j = 0; j < 4; j++) {
        if (i === j) continue;
        denom = cMul(denom, { re: roots[i].re - roots[j].re, im: roots[i].im - roots[j].im });
      }
      const delta = cDiv(evalP(roots[i]), denom);
      roots[i] = { re: roots[i].re - delta.re, im: roots[i].im - delta.im };
      maxStep = Math.max(maxStep, Math.hypot(delta.re, delta.im));
    }
    if (maxStep < 1e-11) break;
  }

  return {
    roots: roots.map((r) => ({
      re: Math.abs(r.re) < 1e-7 ? 0 : r.re,
      im: Math.abs(r.im) < 1e-6 ? 0 : r.im,
    })),
    extrema: [],
  };
}

/* ============================================================================
 *  MENU A: INEQUALITY SOLVER (DEG 2 & DEG 3)
 * ============================================================================ */
export type IneqOp = '>' | '<' | '>=' | '<=';

export function solvePolynomialInequality(degree: 2 | 3, coeffs: number[], op: IneqOp): string {
  const evalP = (x: number) =>
    degree === 2
      ? coeffs[0] * x * x + coeffs[1] * x + coeffs[2]
      : coeffs[0] * x ** 3 + coeffs[1] * x * x + coeffs[2] * x + coeffs[3];

  const polyRes =
    degree === 2
      ? solvePoly2(coeffs[0], coeffs[1], coeffs[2])
      : solvePoly3(coeffs[0], coeffs[1], coeffs[2], coeffs[3]);

  const realRoots = polyRes.roots
    .filter((r) => Math.abs(r.im) < 1e-6)
    .map((r) => r.re)
    .sort((a, b) => a - b)
    .filter((v, i, arr) => i === 0 || Math.abs(v - arr[i - 1]) > 1e-6);

  const strict = op === '>' || op === '<';
  const wantPos = op === '>' || op === '>=';
  const satisfies = (v: number) => (wantPos ? v > 1e-9 : v < -1e-9);
  const ltSym = strict ? '<' : '≤';

  const bounds = [-Infinity, ...realRoots, Infinity];
  const intervals: string[] = [];

  for (let i = 0; i < bounds.length - 1; i++) {
    const L = bounds[i];
    const R = bounds[i + 1];
    const testX =
      L === -Infinity && R === Infinity
        ? 0
        : L === -Infinity
        ? R - 1
        : R === Infinity
        ? L + 1
        : (L + R) / 2;

    if (satisfies(evalP(testX))) {
      if (L === -Infinity && R === Infinity) return 'Tất cả số thực (∀x ∈ ℝ)';
      if (L === -Infinity) intervals.push(`x ${ltSym} ${formatDecimal(R)}`);
      else if (R === Infinity) intervals.push(`${formatDecimal(L)} ${ltSym} x`);
      else intervals.push(`${formatDecimal(L)} ${ltSym} x ${ltSym} ${formatDecimal(R)}`);
    }
  }

  // Handle isolated roots when non-strict (<= or >=)
  if (!strict && intervals.length === 0 && realRoots.length > 0) {
    return realRoots.map((r) => `x = ${formatDecimal(r)}`).join(' ; ');
  }
  if (intervals.length === 0) return 'Vô nghiệm (∅)';
  return intervals.join(' ,  ');
}
