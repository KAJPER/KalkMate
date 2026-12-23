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
});
