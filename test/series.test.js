import { describe, it, expect } from "vitest";
import { splitAtGaps } from "@/lib/series";

const M = 60000;
describe("splitAtGaps", () => {
  it("공백이 기준보다 길면 끊는다", () => {
    const s = [{ t: 0 }, { t: 5 * M }, { t: 60 * M }, { t: 65 * M }, { t: 200 * M }];
    expect(splitAtGaps(s, 15 * M).map((g) => g.length)).toEqual([2, 2, 1]);
  });
  it("기준이 없으면 한 줄", () => {
    expect(splitAtGaps([{ t: 0 }, { t: 1e9 }], 0)).toHaveLength(1);
  });
});
