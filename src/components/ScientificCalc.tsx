import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import katex from 'katex';
import { GripHorizontal, Minus, X } from 'lucide-react';
import {
  DEFAULT_VARS,
  evalComplexExpr,
  evaluateFx580,
  formatComplex,
  formatDecimal,
  formatDMS,
  solveEquationFx580,
  solveLinearSystem,
  solvePoly2,
  solvePoly3,
  solvePoly4,
  solvePolynomialInequality,
  toExactSymbolic,
  type AngleUnit,
  type CalcVariables,
  type IneqOp,
} from '../utils/fx580Engine';
import {
  cloneVpam,
  createEmptyVpam,
  deleteBackward,
  insertChar,
  insertTemplate,
  isVpamEmpty,
  moveCursorLeft,
  moveCursorRight,
  moveCursorVertical,
  vpamSlotToExpr,
  type TemplateKind,
  type VpamState,
} from '../utils/vpamAst';
import { VpamView } from './VpamView';

interface ScientificCalcProps {
  onClose: () => void;
}

type FxMode = 'menu' | 'calc' | 'cmplx' | 'vector' | 'table' | 'eqn' | 'ineq';
type EqnSubMode = 'sys2' | 'sys3' | 'poly2' | 'poly3' | 'poly4';

const MODE_LABELS: Record<FxMode, string> = {
  menu: 'MENU',
  calc: 'CALC',
  cmplx: 'CMPLX',
  vector: 'VCT',
  table: 'TABLE',
  eqn: 'EQN',
  ineq: 'INEQ',
};

function renderKatexSafe(tex: string): string {
  try {
    return katex.renderToString(tex, { displayMode: false, throwOnError: false, strict: false });
  } catch {
    return tex;
  }
}

export const ScientificCalc: React.FC<ScientificCalcProps> = ({ onClose }) => {
  const [pos, setPos] = useState({
    x: Math.max(8, Math.min(window.innerWidth - 376, window.innerWidth - 390)),
    y: 62,
  });
  const [minimized, setMinimized] = useState(false);
  const dragRef = useRef<{ sx: number; sy: number; ox: number; oy: number } | null>(null);

  // Keep calculator inside viewport whenever window is resized
  useEffect(() => {
    const clampToViewport = () => {
      const approxW = minimized ? 210 : Math.min(372, window.innerWidth - 16);
      setPos((p) => ({
        x: Math.max(8, Math.min(window.innerWidth - approxW - 8, p.x)),
        y: Math.max(46, Math.min(window.innerHeight - 72, p.y)),
      }));
    };
    window.addEventListener('resize', clampToViewport);
    return () => window.removeEventListener('resize', clampToViewport);
  }, [minimized]);

  // fx-580VN X Core State
  const [mode, setMode] = useState<FxMode>('calc');
  const [angleUnit, setAngleUnit] = useState<AngleUnit>('DEG');
  const [shiftOn, setShiftOn] = useState(false);
  const [alphaOn, setAlphaOn] = useState(false);
  const [stoPending, setStoPending] = useState(false);
  const [vars, setVars] = useState<CalcVariables>(DEFAULT_VARS);

  // MENU 1: Structured Natural-V.P.A.M. State (real fillable boxes!)
  const [vpam, setVpam] = useState<VpamState>(() => createEmptyVpam());
  const [numericResult, setNumericResult] = useState<number | null>(0);
  const [displayMode, setDisplayMode] = useState<'exact' | 'decimal' | 'dms'>('exact');
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [history, setHistory] = useState<{ state: VpamState; val: number }[]>([]);
  const [histIdx, setHistIdx] = useState<number>(-1);
  const [calcPrompt, setCalcPrompt] = useState<{ kind: 'calc' | 'solve'; xVal: string } | null>(null);

  // MENU 2: Complex state
  const [cmplxExpr, setCmplxExpr] = useState('(1+2i)^2 / (1-i)');
  const [cmplxOut, setCmplxOut] = useState<{ text: string; mod: string; arg: string; conj: string } | null>(null);

  // MENU 5: Vector Oxyz state
  const [vA, setVA] = useState<[string, string, string]>(['1', '2', '-1']);
  const [vB, setVB] = useState<[string, string, string]>(['2', '-1', '3']);
  const [vC, setVC] = useState<[string, string, string]>(['0', '1', '2']);

  // MENU 8: Table state
  const [tblFx, setTblFx] = useState('x^3 - 3x + 1');
  const [tblGx, setTblGx] = useState('');
  const [tblStart, setTblStart] = useState('-2');
  const [tblEnd, setTblEnd] = useState('2');
  const [tblStep, setTblStep] = useState('0.5');

  // MENU 9: Equation / System state
  const [eqnSub, setEqnSub] = useState<EqnSubMode>('poly2');
  const [sys2, setSys2] = useState([
    ['2', '1', '5'],
    ['1', '-1', '1'],
  ]);
  const [sys3, setSys3] = useState([
    ['1', '1', '1', '6'],
    ['2', '-1', '1', '3'],
    ['1', '2', '-1', '2'],
  ]);
  const [polyC, setPolyC] = useState<string[]>(['1', '-3', '2', '0', '0']);

  // MENU A: Inequality state
  const [ineqDeg, setIneqDeg] = useState<2 | 3>(2);
  const [ineqOp, setIneqOp] = useState<IneqOp>('>');
  const [ineqC, setIneqC] = useState<string[]>(['1', '-3', '2', '0']);

  // Drag calculator body
  const startDrag = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    dragRef.current = { sx: e.clientX, sy: e.clientY, ox: pos.x, oy: pos.y };
    const onMove = (ev: PointerEvent) => {
      if (!dragRef.current) return;
      setPos({
        x: Math.max(4, Math.min(window.innerWidth - 180, dragRef.current.ox + (ev.clientX - dragRef.current.sx))),
        y: Math.max(46, Math.min(window.innerHeight - 80, dragRef.current.oy + (ev.clientY - dragRef.current.sy))),
      });
    };
    const onUp = () => {
      dragRef.current = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const currentExpr = useMemo(() => vpamSlotToExpr(vpam.root), [vpam.root]);

  const runCalculate = useCallback(() => {
    setShiftOn(false);
    setAlphaOn(false);
    setStoPending(false);

    if (mode === 'cmplx') {
      const z = evalComplexExpr(cmplxExpr);
      if (!z) {
        setCmplxOut({ text: 'Syntax ERROR', mod: '-', arg: '-', conj: '-' });
      } else {
        const r = Math.hypot(z.re, z.im);
        const argRad = Math.atan2(z.im, z.re);
        const argVal =
          angleUnit === 'DEG' ? `${formatDecimal((argRad * 180) / Math.PI)}°` : `${formatDecimal(argRad)} rad`;
        setCmplxOut({
          text: formatComplex(z),
          mod: formatDecimal(r),
          arg: argVal,
          conj: formatComplex({ re: z.re, im: -z.im }),
        });
      }
      return;
    }

    if (mode !== 'calc') return;
    if (isVpamEmpty(vpam.root)) return;

    const raw = vpamSlotToExpr(vpam.root);
    if (!raw.trim()) return;

    if (raw.includes('=')) {
      const sol = solveEquationFx580(raw, vars, angleUnit, vars.X || 0);
      if (!sol) {
        setNumericResult(NaN);
        setStatusMessage("Can't Solve (Không tìm thấy nghiệm)");
      } else {
        setNumericResult(sol.x);
        setVars((v) => ({ ...v, X: sol.x, Ans: sol.x }));
        setStatusMessage(`SOLVE: X = ${formatDecimal(sol.x)}   (L-R ≈ ${sol.residual.toExponential(1)})`);
      }
      return;
    }

    const val = evaluateFx580(raw, vars, angleUnit);
    setNumericResult(val);
    setDisplayMode('exact');
    setStatusMessage('');
    if (Number.isFinite(val)) {
      setVars((v) => ({ ...v, Ans: val }));
      setHistory((prev) => [{ state: cloneVpam(vpam), val }, ...prev].slice(0, 20));
      setHistIdx(-1);
    }
  }, [angleUnit, cmplxExpr, mode, vars, vpam]);

  const handleTemplateOrChar = useCallback(
    (normal: { char?: string; tpl?: TemplateKind }, shiftOpt?: { char?: string; tpl?: TemplateKind }, alphaChar?: string) => {
      // STO -> store to variable A..F, X, Y, M
      if (stoPending && alphaChar && ['A', 'B', 'C', 'D', 'E', 'F', 'X', 'Y', 'M'].includes(alphaChar)) {
        const valToStore = numericResult !== null && Number.isFinite(numericResult) ? numericResult : vars.Ans;
        setVars((prev) => ({ ...prev, [alphaChar]: valToStore }));
        setStatusMessage(`Ans → ${alphaChar}  (${formatDecimal(valToStore)})`);
        setStoPending(false);
        setShiftOn(false);
        setAlphaOn(false);
        return;
      }

      const useShift = shiftOn && shiftOpt !== undefined;
      const useAlpha = alphaOn && alphaChar !== undefined;
      setShiftOn(false);
      setAlphaOn(false);
      setStoPending(false);

      if (mode === 'cmplx') {
        const str = useAlpha ? alphaChar! : useShift ? shiftOpt!.char ?? '' : normal.char ?? '';
        if (str) setCmplxExpr((p) => p + str);
        return;
      }

      if (mode !== 'calc') setMode('calc');
      setStatusMessage('');

      if (useAlpha && alphaChar) {
        setVpam((prev) => insertChar(prev, alphaChar));
      } else if (useShift && shiftOpt) {
        if (shiftOpt.tpl) setVpam((prev) => insertTemplate(prev, shiftOpt.tpl!));
        else if (shiftOpt.char) setVpam((prev) => insertChar(prev, shiftOpt.char!));
      } else {
        if (normal.tpl) setVpam((prev) => insertTemplate(prev, normal.tpl!));
        else if (normal.char) setVpam((prev) => insertChar(prev, normal.char!));
      }
    },
    [alphaOn, mode, numericResult, shiftOn, stoPending, vars.Ans]
  );

  const handleDel = useCallback(() => {
    setShiftOn(false);
    setAlphaOn(false);
    if (mode === 'cmplx') {
      setCmplxExpr((p) => p.slice(0, -1));
      return;
    }
    setVpam((prev) => deleteBackward(prev));
  }, [mode]);

  const handleAC = useCallback(() => {
    setShiftOn(false);
    setAlphaOn(false);
    setStoPending(false);
    setCalcPrompt(null);
    if (mode === 'cmplx') {
      setCmplxExpr('');
      setCmplxOut(null);
      return;
    }
    setVpam(createEmptyVpam());
    setNumericResult(0);
    setStatusMessage('');
    setHistIdx(-1);
  }, [mode]);

  const handleToggleSD = useCallback(() => {
    if (numericResult === null || !Number.isFinite(numericResult)) return;
    setDisplayMode((m) => (m === 'exact' ? 'decimal' : 'exact'));
  }, [numericResult]);

  const handleDpad = useCallback(
    (dir: 'left' | 'right' | 'up' | 'down') => {
      if (mode !== 'calc') return;
      if (dir === 'left') {
        setVpam((prev) => moveCursorLeft(prev));
        return;
      }
      if (dir === 'right') {
        setVpam((prev) => moveCursorRight(prev));
        return;
      }
      const movedVert = moveCursorVertical(vpam, dir);
      if (movedVert) {
        setVpam(movedVert);
        return;
      }
      // At root level -> browse calculation history!
      if (history.length > 0) {
        const nextIdx =
          dir === 'up'
            ? Math.min(history.length - 1, histIdx + 1)
            : Math.max(0, histIdx - 1);
        setHistIdx(nextIdx);
        const item = history[nextIdx];
        if (item) {
          setVpam(cloneVpam(item.state));
          setNumericResult(item.val);
        }
      }
    },
    [histIdx, history, mode, vpam]
  );

  // Full Physical Keyboard Support directly into Natural-V.P.A.M. boxes!
  useEffect(() => {
    if (minimized || mode !== 'calc' || calcPrompt) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleDpad('left');
      } else if (e.key === 'ArrowRight' || e.key === 'Tab') {
        e.preventDefault();
        handleDpad('right');
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        handleDpad('up');
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        handleDpad('down');
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleDel();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        runCalculate();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        handleAC();
      } else if (e.key === '/') {
        e.preventDefault();
        setVpam((prev) => insertTemplate(prev, 'frac'));
      } else if (e.key === '^') {
        e.preventDefault();
        setVpam((prev) => insertTemplate(prev, 'pow'));
      } else if (e.key === '*') {
        e.preventDefault();
        setVpam((prev) => insertChar(prev, '×'));
      } else if (/^[0-9.+\-()=,]$/.test(e.key)) {
        e.preventDefault();
        setVpam((prev) => insertChar(prev, e.key));
      } else if (e.key.toLowerCase() === 'x') {
        e.preventDefault();
        setVpam((prev) => insertChar(prev, 'X'));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [calcPrompt, handleAC, handleDel, handleDpad, minimized, mode, runCalculate]);

  const handleCalcOrSolve = () => {
    if (mode !== 'calc') {
      setMode('calc');
      return;
    }
    if (shiftOn) {
      setShiftOn(false);
      setCalcPrompt({ kind: 'solve', xVal: String(vars.X || 0) });
    } else {
      setCalcPrompt({ kind: 'calc', xVal: String(vars.X || 1) });
    }
  };

  const submitCalcPrompt = () => {
    if (!calcPrompt) return;
    const xNum = evaluateFx580(calcPrompt.xVal, vars, angleUnit);
    const safeX = Number.isFinite(xNum) ? xNum : 0;
    const raw = currentExpr || 'X';
    if (calcPrompt.kind === 'calc') {
      const val = evaluateFx580(raw, vars, angleUnit, safeX);
      setNumericResult(val);
      setVars((v) => ({ ...v, X: safeX, Ans: Number.isFinite(val) ? val : v.Ans }));
      setStatusMessage(`CALC tại X = ${formatDecimal(safeX)}`);
      setDisplayMode('exact');
    } else {
      const sol = solveEquationFx580(raw, vars, angleUnit, safeX);
      if (!sol) {
        setNumericResult(NaN);
        setStatusMessage("Can't Solve — thử giá trị khởi đầu X khác");
      } else {
        setNumericResult(sol.x);
        setVars((v) => ({ ...v, X: sol.x, Ans: sol.x }));
        setStatusMessage(`SOLVE: X = ${formatDecimal(sol.x)} (L-R = ${sol.residual.toExponential(1)})`);
        setDisplayMode('decimal');
      }
    }
    setCalcPrompt(null);
  };

  // Auto-evaluate Complex
  useEffect(() => {
    if (mode === 'cmplx' && cmplxExpr.trim()) {
      const z = evalComplexExpr(cmplxExpr);
      if (z) {
        const r = Math.hypot(z.re, z.im);
        const argRad = Math.atan2(z.im, z.re);
        const argVal =
          angleUnit === 'DEG' ? `${formatDecimal((argRad * 180) / Math.PI)}°` : `${formatDecimal(argRad)} rad`;
        setCmplxOut({
          text: formatComplex(z),
          mod: formatDecimal(r),
          arg: argVal,
          conj: formatComplex({ re: z.re, im: -z.im }),
        });
      }
    }
  }, [angleUnit, cmplxExpr, mode]);

  // Derived LCD output for MENU 1
  const exactObj = useMemo(
    () => (numericResult !== null && Number.isFinite(numericResult) ? toExactSymbolic(numericResult) : null),
    [numericResult]
  );

  const resultHtml = useMemo(() => {
    if (numericResult === null) return '';
    if (!Number.isFinite(numericResult)) return '<span class="fx-err">Math ERROR</span>';
    if (displayMode === 'dms') return formatDMS(numericResult);
    if (displayMode === 'exact' && exactObj) {
      return renderKatexSafe(exactObj.latex);
    }
    return formatDecimal(numericResult);
  }, [displayMode, exactObj, numericResult]);

  // Derived Table rows (MENU 8)
  const tableData = useMemo(() => {
    if (mode !== 'table') return { rows: [], maxF: NaN, minF: NaN };
    const start = parseFloat(tblStart);
    const end = parseFloat(tblEnd);
    const step = parseFloat(tblStep);
    if (!Number.isFinite(start) || !Number.isFinite(end) || !Number.isFinite(step) || step <= 0 || end < start) {
      return { rows: [], maxF: NaN, minF: NaN };
    }
    const rows: { x: number; fx: number; gx: number | null }[] = [];
    let maxF = -Infinity;
    let minF = Infinity;
    for (let i = 0; i <= 45; i++) {
      const x = Number((start + i * step).toFixed(8));
      if (x > end + 1e-9) break;
      const fx = evaluateFx580(tblFx, vars, angleUnit, x);
      const gx = tblGx.trim() ? evaluateFx580(tblGx, vars, angleUnit, x) : null;
      if (Number.isFinite(fx)) {
        if (fx > maxF) maxF = fx;
        if (fx < minF) minF = fx;
      }
      rows.push({ x, fx, gx });
    }
    return { rows, maxF, minF };
  }, [angleUnit, mode, tblEnd, tblFx, tblGx, tblStart, tblStep, vars]);

  // Derived Vector results (MENU 5)
  const vecStats = useMemo(() => {
    const a = vA.map((s) => parseFloat(s) || 0);
    const b = vB.map((s) => parseFloat(s) || 0);
    const c = vC.map((s) => parseFloat(s) || 0);
    const dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const cross = [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0],
    ];
    const triple = cross[0] * c[0] + cross[1] * c[1] + cross[2] * c[2];
    const lenA = Math.hypot(...a);
    const lenB = Math.hypot(...b);
    const cosAng = lenA > 0 && lenB > 0 ? Math.max(-1, Math.min(1, dot / (lenA * lenB))) : 0;
    const ang =
      angleUnit === 'DEG' ? `${((Math.acos(cosAng) * 180) / Math.PI).toFixed(2)}°` : `${Math.acos(cosAng).toFixed(4)} rad`;
    return { dot, cross, triple, lenA, lenB, ang };
  }, [angleUnit, vA, vB, vC]);

  // Derived Equation Solution (MENU 9)
  const eqnOutput = useMemo(() => {
    if (mode !== 'eqn') return null;
    if (eqnSub === 'sys2') {
      const m = sys2.map((r) => [parseFloat(r[0]) || 0, parseFloat(r[1]) || 0]);
      const rhs = sys2.map((r) => parseFloat(r[2]) || 0);
      const res = solveLinearSystem(m, rhs);
      if (res.status !== 'unique') {
        return { lines: [res.status === 'none' ? 'Vô nghiệm' : 'Vô số nghiệm'], extra: [] };
      }
      return {
        lines: [`x = ${formatDecimal(res.values[0])}`, `y = ${formatDecimal(res.values[1])}`],
        extra: [],
      };
    }
    if (eqnSub === 'sys3') {
      const m = sys3.map((r) => [parseFloat(r[0]) || 0, parseFloat(r[1]) || 0, parseFloat(r[2]) || 0]);
      const rhs = sys3.map((r) => parseFloat(r[3]) || 0);
      const res = solveLinearSystem(m, rhs);
      if (res.status !== 'unique') {
        return { lines: [res.status === 'none' ? 'Vô nghiệm' : 'Vô số nghiệm'], extra: [] };
      }
      return {
        lines: [
          `x = ${formatDecimal(res.values[0])}`,
          `y = ${formatDecimal(res.values[1])}`,
          `z = ${formatDecimal(res.values[2])}`,
        ],
        extra: [],
      };
    }
    const nums = polyC.map((s) => parseFloat(s) || 0);
    const res =
      eqnSub === 'poly2'
        ? solvePoly2(nums[0], nums[1], nums[2])
        : eqnSub === 'poly3'
        ? solvePoly3(nums[0], nums[1], nums[2], nums[3])
        : solvePoly4(nums[0], nums[1], nums[2], nums[3], nums[4]);
    const lines =
      res.roots.length > 0 ? res.roots.map((r, i) => `x${i + 1} = ${formatComplex(r)}`) : [res.note || 'Vô nghiệm'];
    return { lines, extra: res.extrema };
  }, [eqnSub, mode, polyC, sys2, sys3]);

  // Derived Inequality Solution (MENU A)
  const ineqOutput = useMemo(() => {
    if (mode !== 'ineq') return '';
    const nums = ineqC.map((s) => parseFloat(s) || 0);
    return solvePolynomialInequality(ineqDeg, nums, ineqOp);
  }, [ineqC, ineqDeg, ineqOp, mode]);

  if (minimized) {
    return (
      <div className="fx580-minimized" style={{ left: pos.x, top: pos.y }} onPointerDown={startDrag}>
        <span className="fx-brand-mini">CASIO fx-580VN X</span>
        <button type="button" className="fx-win-btn" onClick={() => setMinimized(false)} title="Mở rộng">
          Mở
        </button>
        <button type="button" className="fx-win-btn" onClick={onClose} title="Đóng">
          <X size={13} />
        </button>
      </div>
    );
  }

  return (
    <div className="fx580-shell" style={{ left: pos.x, top: pos.y }}>
      {/* Top Metallic Brand Header (Draggable) */}
      <div className="fx580-top" onPointerDown={startDrag}>
        <div className="fx580-brand-left">
          <GripHorizontal size={14} className="fx-grip" />
          <span className="fx-casio">CASIO</span>
          <span className="fx-model">fx-580VN X</span>
        </div>
        <div className="fx580-brand-right">
          <div className="fx-solar" title="ClassWiz Solar">
            <span />
            <span />
            <span />
            <span />
          </div>
          <button type="button" className="fx-win-btn" onClick={() => setMinimized(true)} title="Thu gọn">
            <Minus size={13} />
          </button>
          <button type="button" className="fx-win-btn" onClick={onClose} title="Đóng máy tính">
            <X size={14} />
          </button>
        </div>
      </div>

      <div className="fx580-subtitle-row">
        <span>CLASSWIZ</span>
        <span>NATURAL-V.P.A.M.</span>
      </div>

      {/* High-Resolution ClassWiz LCD Screen */}
      <div className="fx580-lcd">
        <div className="fx-lcd-status">
          <span className={`fx-ind ${shiftOn ? 'on-shift' : ''}`}>S</span>
          <span className={`fx-ind ${alphaOn ? 'on-alpha' : ''}`}>A</span>
          <span className={`fx-ind ${stoPending ? 'on-shift' : ''}`}>STO</span>
          <button
            type="button"
            className="fx-ind-btn"
            onClick={() => setAngleUnit((u) => (u === 'DEG' ? 'RAD' : 'DEG'))}
            title="Chuyển đổi Độ (D) / Radian (R)"
          >
            {angleUnit === 'DEG' ? 'D' : 'R'}
          </button>
          <span className="fx-ind on">Math</span>
          <span className="fx-ind-mode">{MODE_LABELS[mode]}</span>
        </div>

        {mode === 'menu' && (
          <div className="fx-lcd-menu">
            <button type="button" onClick={() => setMode('calc')}>
              <strong>1</strong>
              <span>Tính toán</span>
            </button>
            <button type="button" onClick={() => setMode('cmplx')}>
              <strong>2</strong>
              <span>Số phức i</span>
            </button>
            <button type="button" onClick={() => setMode('vector')}>
              <strong>5</strong>
              <span>Vectơ Oxyz</span>
            </button>
            <button type="button" onClick={() => setMode('table')}>
              <strong>8</strong>
              <span>Bảng f(x)</span>
            </button>
            <button type="button" onClick={() => setMode('eqn')}>
              <strong>9</strong>
              <span>PT / Hệ PT</span>
            </button>
            <button type="button" onClick={() => setMode('ineq')}>
              <strong>A</strong>
              <span>Bất PT</span>
            </button>
          </div>
        )}

        {mode === 'calc' && (
          <div className="fx-lcd-calc">
            {/* Interactive Natural-V.P.A.M. Fillable Math Boxes! */}
            <VpamView
              root={vpam.root}
              cursor={vpam.cursor}
              onSelectCursor={(cursor) => setVpam((prev) => ({ ...prev, cursor }))}
            />

            {calcPrompt && (
              <div className="fx-inline-prompt">
                <span>{calcPrompt.kind === 'solve' ? 'SOLVE (X đầu):' : 'CALC X ='}</span>
                <input
                  autoFocus
                  type="text"
                  value={calcPrompt.xVal}
                  onChange={(e) => setCalcPrompt({ ...calcPrompt, xVal: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') submitCalcPrompt();
                    if (e.key === 'Escape') setCalcPrompt(null);
                  }}
                />
                <button type="button" onClick={submitCalcPrompt}>
                  =
                </button>
              </div>
            )}

            {statusMessage && <div className="fx-lcd-note">{statusMessage}</div>}

            <div className="fx-result-line">
              {displayMode === 'exact' && exactObj && exactObj.text !== formatDecimal(numericResult ?? 0) && (
                <span className="fx-sd-hint">S⇔D</span>
              )}
              <div className="fx-result-val" dangerouslySetInnerHTML={{ __html: resultHtml }} />
            </div>
          </div>
        )}

        {mode === 'cmplx' && (
          <div className="fx-lcd-pane">
            <div className="fx-pane-row">
              <label>z =</label>
              <input
                type="text"
                value={cmplxExpr}
                onChange={(e) => setCmplxExpr(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && runCalculate()}
                placeholder="VD: (1+2i)^3 / (1-i)"
              />
            </div>
            {cmplxOut && (
              <div className="fx-pane-results">
                <div className="fx-big-res">{cmplxOut.text}</div>
                <div>
                  |z| = <strong>{cmplxOut.mod}</strong> &nbsp;|&nbsp; arg = <strong>{cmplxOut.arg}</strong>
                </div>
                <div>
                  Liên hợp z̄ = <strong>{cmplxOut.conj}</strong>
                </div>
              </div>
            )}
          </div>
        )}

        {mode === 'vector' && (
          <div className="fx-lcd-pane">
            <div className="fx-vec-grid">
              <span>a</span>
              {vA.map((v, i) => (
                <input
                  key={i}
                  type="number"
                  value={v}
                  onChange={(e) => {
                    const next = [...vA] as [string, string, string];
                    next[i] = e.target.value;
                    setVA(next);
                  }}
                />
              ))}
              <span>b</span>
              {vB.map((v, i) => (
                <input
                  key={i}
                  type="number"
                  value={v}
                  onChange={(e) => {
                    const next = [...vB] as [string, string, string];
                    next[i] = e.target.value;
                    setVB(next);
                  }}
                />
              ))}
              <span>c</span>
              {vC.map((v, i) => (
                <input
                  key={i}
                  type="number"
                  value={v}
                  onChange={(e) => {
                    const next = [...vC] as [string, string, string];
                    next[i] = e.target.value;
                    setVC(next);
                  }}
                />
              ))}
            </div>
            <div className="fx-pane-results">
              <div>
                a·b = <strong>{formatDecimal(vecStats.dot)}</strong> &nbsp;|&nbsp; ∠ = <strong>{vecStats.ang}</strong>
              </div>
              <div>
                [a, b] = <strong>({vecStats.cross.map(formatDecimal).join('; ')})</strong>
              </div>
              <div>
                [a,b]·c = <strong>{formatDecimal(vecStats.triple)}</strong> &nbsp;|&nbsp; |a|={vecStats.lenA.toFixed(2)}
              </div>
            </div>
          </div>
        )}

        {mode === 'table' && (
          <div className="fx-lcd-pane">
            <div className="fx-pane-row">
              <label>f(x)=</label>
              <input value={tblFx} onChange={(e) => setTblFx(e.target.value)} placeholder="x^3 - 3x + 1" />
            </div>
            <div className="fx-pane-row compact">
              <label>g(x)=</label>
              <input value={tblGx} onChange={(e) => setTblGx(e.target.value)} placeholder="(tùy chọn)" />
              <input className="w-sm" value={tblStart} onChange={(e) => setTblStart(e.target.value)} title="Start" />
              <input className="w-sm" value={tblEnd} onChange={(e) => setTblEnd(e.target.value)} title="End" />
              <input className="w-sm" value={tblStep} onChange={(e) => setTblStep(e.target.value)} title="Step" />
            </div>
            <div className="fx-table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>x</th>
                    <th>f(x)</th>
                    {tblGx.trim() && <th>g(x)</th>}
                  </tr>
                </thead>
                <tbody>
                  {tableData.rows.map((r, i) => {
                    const isMax = Number.isFinite(r.fx) && Math.abs(r.fx - tableData.maxF) < 1e-9;
                    const isMin = Number.isFinite(r.fx) && Math.abs(r.fx - tableData.minF) < 1e-9;
                    return (
                      <tr key={i} className={isMax ? 'fx-max-row' : isMin ? 'fx-min-row' : ''}>
                        <td>{formatDecimal(r.x)}</td>
                        <td>
                          {formatDecimal(r.fx)} {isMax ? '▲' : isMin ? '▼' : ''}
                        </td>
                        {tblGx.trim() && <td>{r.gx !== null ? formatDecimal(r.gx) : ''}</td>}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {mode === 'eqn' && (
          <div className="fx-lcd-pane">
            <div className="fx-sub-tabs">
              {([
                ['poly2', 'Bậc 2'],
                ['poly3', 'Bậc 3'],
                ['poly4', 'Bậc 4'],
                ['sys2', 'Hệ 2 ẩn'],
                ['sys3', 'Hệ 3 ẩn'],
              ] as [EqnSubMode, string][]).map(([id, lbl]) => (
                <button key={id} type="button" className={eqnSub === id ? 'active' : ''} onClick={() => setEqnSub(id)}>
                  {lbl}
                </button>
              ))}
            </div>

            {eqnSub === 'sys2' && (
              <div className="fx-coeff-matrix">
                {sys2.map((row, r) => (
                  <div key={r} className="fx-coeff-row">
                    {row.map((val, c) => (
                      <input
                        key={c}
                        type="number"
                        value={val}
                        onChange={(e) => {
                          const next = sys2.map((rr) => [...rr]);
                          next[r][c] = e.target.value;
                          setSys2(next);
                        }}
                      />
                    ))}
                  </div>
                ))}
              </div>
            )}

            {eqnSub === 'sys3' && (
              <div className="fx-coeff-matrix">
                {sys3.map((row, r) => (
                  <div key={r} className="fx-coeff-row">
                    {row.map((val, c) => (
                      <input
                        key={c}
                        type="number"
                        value={val}
                        onChange={(e) => {
                          const next = sys3.map((rr) => [...rr]);
                          next[r][c] = e.target.value;
                          setSys3(next);
                        }}
                      />
                    ))}
                  </div>
                ))}
              </div>
            )}

            {(eqnSub === 'poly2' || eqnSub === 'poly3' || eqnSub === 'poly4') && (
              <div className="fx-coeff-row">
                {(eqnSub === 'poly2' ? ['a', 'b', 'c'] : eqnSub === 'poly3' ? ['a', 'b', 'c', 'd'] : ['a', 'b', 'c', 'd', 'e']).map(
                  (lbl, idx) => (
                    <label key={lbl} className="fx-c-box">
                      <span>{lbl}</span>
                      <input
                        type="number"
                        value={polyC[idx]}
                        onChange={(e) => {
                          const next = [...polyC];
                          next[idx] = e.target.value;
                          setPolyC(next);
                        }}
                      />
                    </label>
                  )
                )}
              </div>
            )}

            {eqnOutput && (
              <div className="fx-pane-results">
                <div className="fx-roots-list">
                  {eqnOutput.lines.map((ln, i) => (
                    <div key={i}>
                      <strong>{ln}</strong>
                    </div>
                  ))}
                </div>
                {eqnOutput.extra.map((ex, i) => (
                  <div key={i} className="fx-extrema-line">
                    {ex}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {mode === 'ineq' && (
          <div className="fx-lcd-pane">
            <div className="fx-sub-tabs">
              <button type="button" className={ineqDeg === 2 ? 'active' : ''} onClick={() => setIneqDeg(2)}>
                BPT Bậc 2
              </button>
              <button type="button" className={ineqDeg === 3 ? 'active' : ''} onClick={() => setIneqDeg(3)}>
                BPT Bậc 3
              </button>
              {(['>', '<', '>=', '<='] as IneqOp[]).map((op) => (
                <button key={op} type="button" className={ineqOp === op ? 'active' : ''} onClick={() => setIneqOp(op)}>
                  {op === '>=' ? '≥0' : op === '<=' ? '≤0' : `${op}0`}
                </button>
              ))}
            </div>
            <div className="fx-coeff-row">
              {(ineqDeg === 2 ? ['a', 'b', 'c'] : ['a', 'b', 'c', 'd']).map((lbl, idx) => (
                <label key={lbl} className="fx-c-box">
                  <span>{lbl}</span>
                  <input
                    type="number"
                    value={ineqC[idx]}
                    onChange={(e) => {
                      const next = [...ineqC];
                      next[idx] = e.target.value;
                      setIneqC(next);
                    }}
                  />
                </label>
              ))}
            </div>
            <div className="fx-pane-results">
              <div className="fx-big-res">{ineqOutput}</div>
            </div>
          </div>
        )}
      </div>

      {/* Authentic Casio fx-580VN X Top Control Row */}
      <div className="fx580-ctrl-row">
        <div className="fx-ctrl-col">
          <button
            type="button"
            className={`fx-k-round shift ${shiftOn ? 'lit' : ''}`}
            onClick={() => {
              setShiftOn((v) => !v);
              setAlphaOn(false);
            }}
          >
            SHIFT
          </button>
          <button
            type="button"
            className="fx-k-mini"
            onClick={() => {
              setMode('calc');
              setStatusMessage(
                `A=${formatDecimal(vars.A)} B=${formatDecimal(vars.B)} C=${formatDecimal(vars.C)} X=${formatDecimal(vars.X)} M=${formatDecimal(vars.M)}`
              );
            }}
            title="Xem các biến đã lưu A, B, C, X, M"
          >
            OPTN
          </button>
        </div>

        <div className="fx-ctrl-col">
          <button
            type="button"
            className={`fx-k-round alpha ${alphaOn ? 'lit' : ''}`}
            onClick={() => {
              setAlphaOn((v) => !v);
              setShiftOn(false);
            }}
          >
            ALPHA
          </button>
          <button
            type="button"
            className="fx-k-mini"
            onClick={handleCalcOrSolve}
            title="CALC (tính tại X) · SHIFT+CALC = SOLVE giải phương trình"
          >
            <em className="k-s">SOLVE</em>
            <span>CALC</span>
          </button>
        </div>

        {/* Classic Casio ClassWiz 4-Way D-Pad (Moves smoothly between fillable □ boxes!) */}
        <div className="fx-dpad">
          <button type="button" className="dp up" onClick={() => handleDpad('up')} title="Lên (cận trên / tử số / lịch sử)">
            ▲
          </button>
          <button type="button" className="dp left" onClick={() => handleDpad('left')} title="Sang trái">
            ◄
          </button>
          <button type="button" className="dp right" onClick={() => handleDpad('right')} title="Sang phải / ô tiếp theo">
            ►
          </button>
          <button type="button" className="dp down" onClick={() => handleDpad('down')} title="Xuống (cận dưới / mẫu số / lịch sử)">
            ▼
          </button>
        </div>

        <div className="fx-ctrl-col">
          <button
            type="button"
            className={`fx-k-round menu ${mode === 'menu' ? 'lit' : ''}`}
            onClick={() => setMode((m) => (m === 'menu' ? 'calc' : 'menu'))}
          >
            MENU
          </button>
          <button
            type="button"
            className="fx-k-mini"
            onClick={() => handleTemplateOrChar({ tpl: 'integral' }, { tpl: 'deriv' }, ':')}
            title="Tích phân 3 ô trống · SHIFT = Đạo hàm d/dx 2 ô trống"
          >
            <em className="k-s">d/dx</em>
            <span>∫dx</span>
          </button>
        </div>

        <div className="fx-ctrl-col">
          <button type="button" className="fx-k-round on" onClick={handleAC} title="Xóa màn hình (AC)">
            ON
          </button>
          <button
            type="button"
            className="fx-k-mini"
            onClick={() => handleTemplateOrChar({ char: 'X' }, { char: '=' }, 'X')}
            title="Biến x · SHIFT = dấu '=' (để SOLVE)"
          >
            <em className="k-s">=</em>
            <span>x</span>
          </button>
        </div>
      </div>

      {/* Scientific Function Keypad (6 columns × 3 rows — ALL structured boxes!) */}
      <div className="fx580-sci-grid">
        <button type="button" className="fx-k-sci" onClick={() => handleTemplateOrChar({ tpl: 'frac' }, { char: 'gcd(' }, 'A')}>
          <em className="k-s">GCD</em>
          <em className="k-a">A</em>
          <span>□/□</span>
        </button>
        <button type="button" className="fx-k-sci" onClick={() => handleTemplateOrChar({ tpl: 'sqrt' }, { tpl: 'cbrt' }, 'B')}>
          <em className="k-s">∛□</em>
          <em className="k-a">B</em>
          <span>√□</span>
        </button>
        <button type="button" className="fx-k-sci" onClick={() => handleTemplateOrChar({ tpl: 'pow2' }, { tpl: 'pow3' }, 'C')}>
          <em className="k-s">x³</em>
          <em className="k-a">C</em>
          <span>x²</span>
        </button>
        <button type="button" className="fx-k-sci" onClick={() => handleTemplateOrChar({ tpl: 'pow' }, { tpl: 'nroot' }, 'D')}>
          <em className="k-s">ⁿ√</em>
          <em className="k-a">D</em>
          <span>x^□</span>
        </button>
        <button type="button" className="fx-k-sci" onClick={() => handleTemplateOrChar({ tpl: 'logbase' }, { tpl: 'exp10' }, 'E')}>
          <em className="k-s">10ˣ</em>
          <em className="k-a">E</em>
          <span>logₐ</span>
        </button>
        <button type="button" className="fx-k-sci" onClick={() => handleTemplateOrChar({ char: 'ln(' }, { tpl: 'expE' }, 'F')}>
          <em className="k-s">eˣ</em>
          <em className="k-a">F</em>
          <span>ln</span>
        </button>

        <button type="button" className="fx-k-sci" onClick={() => handleTemplateOrChar({ char: '-' }, { tpl: 'abs' }, 'A')}>
          <em className="k-s">Abs</em>
          <span>(-)</span>
        </button>
        <button
          type="button"
          className="fx-k-sci"
          onClick={() => {
            if (numericResult !== null && Number.isFinite(numericResult)) {
              setDisplayMode((m) => (m === 'dms' ? 'decimal' : 'dms'));
            }
          }}
          title="Đổi kết quả sang Độ - Phút - Giây"
        >
          <em className="k-s">DMS</em>
          <span>° &apos; &quot;</span>
        </button>
        <button type="button" className="fx-k-sci" onClick={() => handleTemplateOrChar({ tpl: 'powNeg1' }, { char: '!' }, 'i')}>
          <em className="k-s">x!</em>
          <em className="k-a">i</em>
          <span>x⁻¹</span>
        </button>
        <button type="button" className="fx-k-sci" onClick={() => handleTemplateOrChar({ char: 'sin(' }, { char: 'asin(' })}>
          <em className="k-s">sin⁻¹</em>
          <span>sin</span>
        </button>
        <button type="button" className="fx-k-sci" onClick={() => handleTemplateOrChar({ char: 'cos(' }, { char: 'acos(' })}>
          <em className="k-s">cos⁻¹</em>
          <span>cos</span>
        </button>
        <button type="button" className="fx-k-sci" onClick={() => handleTemplateOrChar({ char: 'tan(' }, { char: 'atan(' })}>
          <em className="k-s">tan⁻¹</em>
          <span>tan</span>
        </button>

        <button
          type="button"
          className={`fx-k-sci ${stoPending ? 'lit-sto' : ''}`}
          onClick={() => {
            setStoPending((v) => !v);
            setAlphaOn(true);
            setShiftOn(false);
          }}
          title="Lưu kết quả vào biến A, B, C, D, E, F, X, Y, M"
        >
          <em className="k-s">RCL</em>
          <span>STO</span>
        </button>
        <button type="button" className="fx-k-sci" onClick={() => handleTemplateOrChar({ char: '(' }, { char: 'lcm(' })}>
          <em className="k-s">LCM</em>
          <span>(</span>
        </button>
        <button type="button" className="fx-k-sci" onClick={() => handleTemplateOrChar({ char: ')' }, { char: ',' }, 'X')}>
          <em className="k-s">,</em>
          <em className="k-a">X</em>
          <span>)</span>
        </button>
        <button type="button" className="fx-k-sci sd-key" onClick={handleToggleSD} title="Chuyển phân số / căn thức ↔ số thập phân">
          <em className="k-a">Y</em>
          <span>S⇔D</span>
        </button>
        <button
          type="button"
          className="fx-k-sci"
          onClick={() => {
            const delta = numericResult !== null && Number.isFinite(numericResult) ? numericResult : 0;
            const sign = shiftOn ? -1 : 1;
            setShiftOn(false);
            setVars((v) => {
              const nm = v.M + sign * delta;
              setStatusMessage(`M = ${formatDecimal(nm)}`);
              return { ...v, M: nm };
            });
          }}
          title="Cộng vào bộ nhớ M (SHIFT = M-)"
        >
          <em className="k-s">M-</em>
          <em className="k-a">M</em>
          <span>M+</span>
        </button>
        <button type="button" className="fx-k-sci" onClick={() => handleTemplateOrChar({ char: 'log(' }, { char: 'i' }, 'i')}>
          <em className="k-s">i</em>
          <span>log</span>
        </button>
      </div>

      {/* Classic 5-Column Casio Number Pad */}
      <div className="fx580-num-grid">
        <button type="button" className="fx-k-num" onClick={() => handleTemplateOrChar({ char: '7' })}>
          7
        </button>
        <button type="button" className="fx-k-num" onClick={() => handleTemplateOrChar({ char: '8' })}>
          8
        </button>
        <button type="button" className="fx-k-num" onClick={() => handleTemplateOrChar({ char: '9' })}>
          9
        </button>
        <button type="button" className="fx-k-blue" onClick={handleDel}>
          DEL
        </button>
        <button type="button" className="fx-k-blue" onClick={handleAC}>
          AC
        </button>

        <button type="button" className="fx-k-num" onClick={() => handleTemplateOrChar({ char: '4' })}>
          4
        </button>
        <button type="button" className="fx-k-num" onClick={() => handleTemplateOrChar({ char: '5' })}>
          5
        </button>
        <button type="button" className="fx-k-num" onClick={() => handleTemplateOrChar({ char: '6' })}>
          6
        </button>
        <button type="button" className="fx-k-op" onClick={() => handleTemplateOrChar({ char: '×' }, { char: 'P' })}>
          <em className="k-s">nPr</em>
          <span>×</span>
        </button>
        <button type="button" className="fx-k-op" onClick={() => handleTemplateOrChar({ char: '÷' }, { char: 'C' })}>
          <em className="k-s">nCr</em>
          <span>÷</span>
        </button>

        <button type="button" className="fx-k-num" onClick={() => handleTemplateOrChar({ char: '1' })}>
          1
        </button>
        <button type="button" className="fx-k-num" onClick={() => handleTemplateOrChar({ char: '2' })}>
          2
        </button>
        <button type="button" className="fx-k-num" onClick={() => handleTemplateOrChar({ char: '3' })}>
          3
        </button>
        <button type="button" className="fx-k-op" onClick={() => handleTemplateOrChar({ char: '+' })}>
          +
        </button>
        <button type="button" className="fx-k-op" onClick={() => handleTemplateOrChar({ char: '-' })}>
          −
        </button>

        <button type="button" className="fx-k-num" onClick={() => handleTemplateOrChar({ char: '0' })}>
          0
        </button>
        <button type="button" className="fx-k-num" onClick={() => handleTemplateOrChar({ char: '.' })}>
          .
        </button>
        <button type="button" className="fx-k-num sm" onClick={() => handleTemplateOrChar({ char: '×10^' }, { char: 'π' }, 'e')}>
          <em className="k-s">π</em>
          <em className="k-a">e</em>
          <span>×10ˣ</span>
        </button>
        <button type="button" className="fx-k-num sm" onClick={() => handleTemplateOrChar({ char: 'Ans' })}>
          <span>Ans</span>
        </button>
        <button type="button" className="fx-k-eq" onClick={runCalculate}>
          =
        </button>
      </div>
    </div>
  );
};
