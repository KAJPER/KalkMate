// Bezpieczny parser wzoru funkcji jednej zmiennej ("x^2-3x+1", "2sin(x)", "1/(x-2)").
// Tresc pochodzi od modelu AI, wiec ZADNEGO eval/new Function: tylko lista
// dozwolonych nazw, limit dlugosci i zagniezdzenia. Bledny wzor -> null.

type Fn = (x: number) => number;

const FUNCS: Record<string, Fn> = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan, tg: Math.tan,
  ctg: (v) => 1 / Math.tan(v), cot: (v) => 1 / Math.tan(v),
  asin: Math.asin, acos: Math.acos, atan: Math.atan, arcsin: Math.asin, arccos: Math.acos, arctg: Math.atan,
  sqrt: Math.sqrt, abs: Math.abs, exp: Math.exp,
  ln: Math.log, log: Math.log10, log2: Math.log2,
};
const CONSTS: Record<string, number> = { pi: Math.PI, e: Math.E };
const NAMES = [...Object.keys(FUNCS), ...Object.keys(CONSTS), "x"].sort((a, b) => b.length - a.length);

const SUPERSCRIPTS = "⁰¹²³⁴⁵⁶⁷⁸⁹";

export function compileExpr(input: string): Fn | null {
  if (typeof input !== "string" || input.length > 120) return null;
  const src = input
    .toLowerCase()
    .replace(/^\s*(?:y|f\(x\))\s*=/, "")
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, (m) => "^" + [...m].map((c) => SUPERSCRIPTS.indexOf(c)).join(""))
    .replace(/[·×]/g, "*").replace(/[−–]/g, "-").replace(/:/g, "/").replace(/π/g, "pi").replace(/√/g, "sqrt")
    .replace(/\*\*/g, "^").replace(/(\d),(\d)/g, "$1.$2")
    .replace(/\s+/g, "");
  if (!src) return null;
  let i = 0;
  let depth = 0;

  const expr = (): Fn => {
    if (++depth > 60) throw new Error("depth");
    let l = term();
    while (src[i] === "+" || src[i] === "-") {
      const op = src[i++], a = l, b = term();
      l = op === "+" ? (x) => a(x) + b(x) : (x) => a(x) - b(x);
    }
    depth--;
    return l;
  };
  const term = (): Fn => {
    let l = unary();
    for (;;) {
      const c = src[i];
      if (c === "*" || c === "/") {
        i++;
        const a = l, b = unary();
        l = c === "*" ? (x) => a(x) * b(x) : (x) => a(x) / b(x);
      } else if (c !== undefined && /[a-z0-9.(|]/.test(c) && !(c === "|" && absOpen > 0)) {
        const a = l, b = power(); // mnozenie bez znaku: 2x, 3(x+1), xsin(x)
        l = (x) => a(x) * b(x);
      } else return l;
    }
  };
  const unary = (): Fn => {
    if (src[i] === "-") { i++; const a = unary(); return (x) => -a(x); }
    if (src[i] === "+") { i++; return unary(); }
    return power();
  };
  const power = (): Fn => {
    const a = atom();
    if (src[i] !== "^") return a;
    i++;
    if (++depth > 60) throw new Error("depth");
    const b = unary(); // prawostronnie: 2^3^2, x^-1
    depth--;
    return (x) => {
      const base = a(x), p = b(x);
      // Pierwiastek nieparzystego stopnia z liczby ujemnej: x^(1/3).
      if (base < 0 && !Number.isInteger(p)) {
        const q = 1 / p;
        if (Math.abs(q - Math.round(q)) < 1e-9 && Math.round(q) % 2 !== 0) return -Math.pow(-base, p);
      }
      return Math.pow(base, p);
    };
  };
  let absOpen = 0;
  const atom = (): Fn => {
    const c = src[i];
    if (c === "(") {
      i++;
      const saved = absOpen; absOpen = 0;
      const a = expr();
      absOpen = saved;
      if (src[i++] !== ")") throw new Error(")");
      return a;
    }
    if (c === "|") {
      i++; absOpen++;
      const a = expr();
      absOpen--;
      if (src[i++] !== "|") throw new Error("|");
      return (x) => Math.abs(a(x));
    }
    const num = /^(?:\d+(?:\.\d+)?|\.\d+)/.exec(src.slice(i));
    if (num) { i += num[0].length; const v = Number(num[0]); return () => v; }
    const name = NAMES.find((n) => src.startsWith(n, i));
    if (!name) throw new Error("token");
    i += name.length;
    if (name === "x") return (x) => x;
    if (name in CONSTS) { const v = CONSTS[name]; return () => v; }
    const f = FUNCS[name];
    // sin^2(x)
    let pow = 1;
    const p = /^\^(\d)/.exec(src.slice(i));
    if (p) { i += 2; pow = Number(p[1]); }
    const a = src[i] === "(" ? atom() : power(); // sin x -> sin(x)
    return pow === 1 ? (x) => f(a(x)) : (x) => Math.pow(f(a(x)), pow);
  };

  try {
    const f = expr();
    return i === src.length ? f : null;
  } catch {
    return null;
  }
}
