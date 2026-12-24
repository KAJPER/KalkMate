import { describe, expect, it } from "vitest";
import { compileExpr } from "@/lib/figures/expr";
import { FIG_H, FIG_W, figureLineToWire, isFigureLine, renderFigure } from "@/lib/figures";

const ink = (j: string) => renderFigure(j)?.data.reduce((a, b) => a + b, 0) ?? -1;

describe("wzory funkcji", () => {
  it.each([
    ["x^2", 3, 9], ["2x-1", 3, 5], ["-x^2", 3, -9], ["y = x²+1", 2, 5], ["3(x+1)", 1, 6], ["2sin(x)", Math.PI / 2, 2],
    ["1/(x-2)", 4, 0.5], ["|x|", -3, 3], ["2|x-1|", -1, 4], ["2^3^2", 0, 512], ["x^(1/3)", -8, -2], ["sin^2(x)", Math.PI / 2, 1],
    ["1,5x", 2, 3], ["sqrt(x)", 9, 3], ["2·x", 4, 8], ["e^x", 0, 1], ["xsin(x)", 0, 0], ["log(x)", 100, 2],
  ])("%s", (src, x, y) => expect(compileExpr(src)!(x)).toBeCloseTo(y, 6));

  it.each(["", "x+", "(x", "process.exit(1)", "constructor", "y=a*x", "x;x", "__proto__", "(".repeat(100) + "x", "x".repeat(200)])(
    "odrzuca %j", (src) => expect(compileExpr(src)).toBeNull());
});

describe("rysunki", () => {
  it("wykres, przeciecie i rownia daja obrazek", () => {
    expect(ink('{"typ":"wykres","x":[-3,3],"funkcje":["x^2"]}')).toBeGreaterThan(300);
    expect(ink('{"typ":"wykres","x":[0,10],"y":[0,10],"osie":["Q","P"],"funkcje":[{"f":"10-x","opis":"D"},{"f":"2+x","opis":"S"}],"punkty":[{"przeciecie":true,"opis":"E","rzut":true}]}')).toBeGreaterThan(300);
    expect(ink('{"typ":"rownia","kat":30,"sily":{"Q":"mg","N":"mg·cosα","T":"μN"}}')).toBeGreaterThan(300);
  });

  it("parabola nie schodzi pod os x", () => {
    const b = renderFigure('{"typ":"wykres","x":[-3,3],"funkcje":["x^2"]}')!;
    const rowInk = (y: number) => b.data.slice(y * b.w, y * b.w + 180).reduce((a, v) => a + v, 0);
    const axis = Array.from({ length: FIG_H }, (_, y) => y).reduce((m, y) => (rowInk(y) > rowInk(m) ? y : m), 0);
    // Dwa piksele pod osia sa tylko kreska osi y (1 px).
    expect(rowInk(axis + 2)).toBe(1);
  });

  it.each([
    "nie json", "[]", "{}", '{"typ":"wykres","funkcje":["alert(1)"]}', '{"typ":"wykres","funkcje":[]}', '{"typ":"rownia","kat":95,"sily":{"Q":"mg"}}',
    '{"typ":"rownia","kat":30}', '{"typ":"kolo"}', '{"typ":"wykres","x":[-3,-1],"funkcje":["sqrt(x)"]}', '{"typ":"wykres","x":[1e308,2],"funkcje":["1/0"]}',
  ])("bledny opis = brak rysunku: %s", (j) => expect(figureLineToWire("@RYS " + j)).toBe(""));

  it("nie wywraca sie na dziwnych zakresach", () => {
    for (const f of ["x", "x^2", "1/x", "tan(x)", "5", "exp(x)", "ln(x)", "1000000x", "-x^2-50"]) {
      for (const x of [[-1, 1], [0, 0.001], [100, 101], [-20, -10], [0, 1e6], [-1e6, 0]]) {
        const b = renderFigure(JSON.stringify({ typ: "wykres", x, funkcje: [{ f, opis: "f" }], punkty: [{ x: x[0], opis: "A", rzut: true }] }));
        if (b) expect([b.w, b.h]).toEqual([FIG_W, FIG_H]);
      }
    }
  });

  it("format dla kalkulatora", () => {
    expect(isFigureLine("  @RYS {}")).toBe(true);
    const [tag, w, h, data, ...rest] = figureLineToWire('@RYS {"typ":"wykres","funkcje":["x"]}').split(" ");
    expect([tag, w, h, rest.length]).toEqual(["@IMG", "250", "64", 0]);
    expect(Buffer.from(data, "base64")).toHaveLength(32 * 64);
  });

  it("LaTeX i drobne odstepstwa modelu nie gubia rysunku", () => {
    const same = (a: string, b: string) => { expect(figureLineToWire(a)).not.toBe(""); expect(figureLineToWire(a)).toBe(figureLineToWire(b)); };
    const row = (kat: string, n: string) => `@RYS {"typ":"rownia","kat":${kat},"opis_kata":"${n}","sily":{"Q":"Q","N":"N","T":"T"}}`;
    const good = row("30", "30°");
    // dokladnie te trzy zapisy przyslal model 2026-12-24
    same(row("30", String.raw`30^\circ`), good);
    same(row("30", String.raw`30^{\\circ}`), good);
    same(row('"30°"', "30°"), good);
    same(row("30", String.raw`\alpha`), row("30", "α"));
    same(row("30", String.raw`\u03b1`), row("30", "α"));
    same("@RYS `" + good.slice(5) + "`", good);
    same('@RYS {"typ":"rownia","kat":30,"opis_kata":"30°","sily":["Q","N","T"]}', good);
    same(String.raw`@RYS {"typ":"rownia","kat":30,"sily":{"N":"mg\cdot\cos\alpha","T":"\frac{mg}{2}"}}`,
      '@RYS {"typ":"rownia","kat":30,"sily":{"N":"mg·cosα","T":"mg/2"}}');
    const plot = (f: string, extra = "") => `@RYS {"typ":"wykres","x":[1,5],"funkcje":[{"f":"${f}"}]${extra}}`;
    same(plot(String.raw`\frac{1}{x}`), plot("((1)/(x))"));
    same(plot(String.raw`y = \sqrt{x}`), plot("sqrt(x)"));
    same(plot("P = 10 - Q", ',"osie":["Q","P"]'), plot("10 - x", ',"osie":["Q","P"]'));
    expect(figureLineToWire("@RYS {zepsute")).toBe("");
  });
});
