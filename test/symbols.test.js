import { describe, it, expect } from "vitest";
import { deflateRawSync } from "node:zlib";
import { unzipFirst, parseKrMaster, parseUsMaster } from "@/lib/symbols/master";
import { buildIndex, searchSymbols, norm } from "@/lib/symbols/search";

// CP949 바이트 (iconv로 확인): 삼성전자, 애플
const SAMSUNG = Buffer.from("bbefbcbac0fcc0da", "hex");
const APPLE_KO = Buffer.from("bed6c7c3", "hex");
const ascii = (s) => Buffer.from(s, "latin1");

/** 국내 .mst 한 줄: 단축코드 9 + 표준코드 12 + 한글명(가변) + 고정 필드 tail(앞 2바이트가 그룹코드) */
function krLine(code, name, group, tail = 227) {
  const nameBuf = typeof name === "string" ? ascii(name) : name;
  const fixed = Buffer.alloc(tail, 0x20);
  fixed.write(group, 0, "latin1");
  return Buffer.concat([ascii(code.padEnd(9)), ascii("KR7000000000"), nameBuf, ascii("   "), fixed]);
}

/** 해외 .cod 한 줄 (탭 구분) */
function usLine(exchange, symbol, nameKo, nameEn, type) {
  const head = ascii(["US", "22", exchange, "X", symbol, exchange + symbol, ""].join("\t"));
  return Buffer.concat([head.subarray(0, head.length), nameKo, ascii(["", nameEn, type, "USD", "4", "", "1.0"].join("\t"))]);
}

const join = (lines, eol = "\n") => Buffer.concat(lines.flatMap((l) => [l, ascii(eol)]));

/** 항목 하나짜리 zip (deflate) */
function zip(name, content) {
  const data = deflateRawSync(content);
  const n = ascii(name);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(8, 8);
  local.writeUInt32LE(data.length, 18);
  local.writeUInt32LE(content.length, 22);
  local.writeUInt16LE(n.length, 26);
  const cdOff = 30 + n.length + data.length;
  const cd = Buffer.alloc(46);
  cd.writeUInt32LE(0x02014b50, 0);
  cd.writeUInt16LE(8, 10);
  cd.writeUInt32LE(data.length, 20);
  cd.writeUInt32LE(content.length, 24);
  cd.writeUInt16LE(n.length, 28);
  cd.writeUInt32LE(0, 42);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(46 + n.length, 12);
  eocd.writeUInt32LE(cdOff, 16);
  return Buffer.concat([local, n, data, cd, n, eocd]);
}

describe("unzipFirst", () => {
  it("deflate 항목 하나를 풀어낸다", () => {
    const content = ascii("hello\nworld\n".repeat(100));
    expect(unzipFirst(zip("a.mst", content)).equals(content)).toBe(true);
  });
  it("zip이 아니면 오류", () => {
    expect(() => unzipFirst(Buffer.alloc(100))).toThrow(/zip/);
  });
});

describe("parseKrMaster", () => {
  const buf = join(
    [
      krLine("005930", SAMSUNG, "ST"),
      krLine("069500", "KODEX 200", "EF"),
      krLine("F70100034", "FUND", "BC"), // 수익증권
      krLine("J0036221D", "WR", "SW"), // 신주인수권
      krLine("Q500067", "ETN", "EN"), // ETN (코드 7자리)
    ],
    "\r\n",
  );
  it("CP949 한글명과 단축코드, 그룹을 읽고 관심종목에 못 넣는 것은 뺀다", () => {
    expect(parseKrMaster(buf, 227)).toEqual([
      { market: "KR", symbol: "005930", name: "삼성전자", group: "ST" },
      { market: "KR", symbol: "069500", name: "KODEX 200", group: "EF" },
    ]);
  });
  it("코스닥은 고정 필드 길이가 다르다 (221)", () => {
    expect(parseKrMaster(join([krLine("000250", "ABC", "ST", 221)]), 221)).toEqual([
      { market: "KR", symbol: "000250", name: "ABC", group: "ST" },
    ]);
  });
});

describe("parseUsMaster", () => {
  it("주식(2)·ETP(3)만, 티커 형식에 맞는 것만", () => {
    const buf = join([
      usLine("NAS", "AAPL", APPLE_KO, "APPLE INC", "2"),
      usLine("AMS", "SPY", ascii(""), "SPDR S&P 500 ETF", "3"),
      usLine("NYS", "BRK/B", ascii("B"), "BERKSHIRE", "2"), // 티커 형식 밖
      usLine("NAS", "COMP", ascii("I"), "INDEX", "1"), // 지수
    ]);
    expect(parseUsMaster(buf)).toEqual([
      { market: "US", symbol: "AAPL", name: "애플", nameEn: "APPLE INC", exchange: "NAS", group: "ST" },
      { market: "US", symbol: "SPY", name: "SPDR S&P 500 ETF", nameEn: "SPDR S&P 500 ETF", exchange: "AMS", group: "ETP" },
    ]);
  });
});

describe("searchSymbols", () => {
  const index = buildIndex([
    { market: "KR", symbol: "005935", name: "삼성전자우", group: "ST" },
    { market: "KR", symbol: "448330", name: "KODEX 삼성전자채권혼합", group: "EF" },
    { market: "KR", symbol: "005930", name: "삼성전자", group: "ST" },
    { market: "KR", symbol: "000660", name: "SK하이닉스", group: "ST" },
    { market: "US", symbol: "APLE", name: "애플 호스피털리티 리츠", nameEn: "APPLE HOSPITALITY REIT", exchange: "NYS", group: "ST" },
    { market: "US", symbol: "AAPX", name: "티렉스 애플(AAPL) 2X", nameEn: "TREX 2X LONG AAPL", exchange: "NAS", group: "ETP" },
    { market: "US", symbol: "PTIV", name: "파인애플 파이낸셜", nameEn: "PINEAPPLE FINANCIAL", exchange: "AMS", group: "ST" },
    { market: "US", symbol: "AAPL", name: "애플", nameEn: "APPLE INC", exchange: "NAS", group: "ST" },
  ]);
  const syms = (q, n) => searchSymbols(index, q, n).map((x) => x.symbol);

  it("한글 종목명: 정확히 일치 → 앞부분 일치 → 포함", () => {
    expect(syms("삼성전자")).toEqual(["005930", "005935", "448330"]);
  });
  it("영문명은 대소문자·공백 무시, 앞부분 일치가 포함보다 먼저", () => {
    expect(syms("apple")).toEqual(["AAPL", "APLE", "PTIV"]);
    expect(syms("Apple Inc")).toEqual(["AAPL"]);
  });
  it("코드·티커 정확히 일치가 가장 먼저, 같은 순위면 주식이 ETF보다 먼저", () => {
    expect(syms("aapl")[0]).toBe("AAPL");
    expect(syms("aap")).toEqual(["AAPL", "AAPX"]);
    expect(syms("005930")).toEqual(["005930"]);
  });
  it("한글명 일부로도 찾고, 결과 수를 제한", () => {
    expect(syms("하이닉스")).toEqual(["000660"]);
    expect(syms("애플", 2)).toEqual(["AAPL", "APLE"]);
  });
  it("빈 검색어는 빈 결과, 결과에 내부 필드 없음", () => {
    expect(searchSymbols(index, "  ")).toEqual([]);
    expect(searchSymbols(index, "005930")[0]).toEqual({ market: "KR", symbol: "005930", name: "삼성전자" });
    expect(searchSymbols(index, "AAPL")[0]).toEqual({ market: "US", symbol: "AAPL", name: "애플", nameEn: "APPLE INC", exchange: "NAS" });
  });
  it("norm", () => {
    expect(norm(" KODEX 200 ")).toBe("kodex200");
    expect(norm("S&P")).toBe("sp");
  });
});

describe("symbolIndex (마스터 받기)", async () => {
  const { vi, beforeEach, afterEach } = await import("vitest");
  const { symbolIndex, findSymbols, resolveSymbols, __resetSymbolIndex } = await import("@/lib/symbols");
  const kr = zip("kospi_code.mst", join(Array.from({ length: 1200 }, (_, i) => krLine(String(100000 + i), i === 0 ? SAMSUNG : `N${i}`, "ST"))));
  const kq = zip("kosdaq_code.mst", join([krLine("000250", "ABC", "ST", 221)]));
  const us = zip("nasmst.cod", join([usLine("NAS", "AAPL", APPLE_KO, "APPLE INC", "2")]));
  const empty = zip("x.cod", Buffer.alloc(0));
  const files = { "kospi_code.mst.zip": kr, "kosdaq_code.mst.zip": kq, "nasmst.cod.zip": us, "nysmst.cod.zip": empty, "amsmst.cod.zip": empty };
  let fetchMock;
  beforeEach(() => {
    __resetSymbolIndex();
    fetchMock = vi.fn(async (url) => new Response(files[url.split("/").pop()]));
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("동시 요청이 몰려도 파일마다 한 번만 받는다", async () => {
    await Promise.all(Array.from({ length: 5 }, () => findSymbols("apple")));
    expect(fetchMock).toHaveBeenCalledTimes(5); // 파일 5개 × 1회
    expect((await findSymbols("삼성전자"))[0]).toMatchObject({ symbol: "100000", name: "삼성전자" });
    expect((await findSymbols("apple"))[0]).toMatchObject({ symbol: "AAPL" });
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  it("처음부터 받기에 실패하면 오류, 다음 호출에서 다시 시도", async () => {
    fetchMock.mockImplementationOnce(async () => new Response("down", { status: 503 }));
    await expect(symbolIndex()).rejects.toThrow(/HTTP 503/);
    await expect(findSymbols("apple")).resolves.toHaveLength(1);
  });

  it("12시간이 지나면 새로 받고, 실패하면 직전 색인을 계속 쓴다", async () => {
    await symbolIndex();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 13 * 60 * 60 * 1000);
    fetchMock.mockImplementation(async () => new Response("down", { status: 503 }));
    expect((await findSymbols("apple"))[0]).toMatchObject({ symbol: "AAPL" });
    expect(fetchMock).toHaveBeenCalledTimes(10);
    expect(console.warn).toHaveBeenCalled();
    vi.useRealTimers();
  });

  it("비정상적으로 작은 마스터는 쓰지 않는다", async () => {
    files["kospi_code.mst.zip"] = empty;
    await expect(symbolIndex()).rejects.toThrow(/비정상/);
    files["kospi_code.mst.zip"] = kr;
  });

  it("다운로드에 타임아웃 신호를 건다", async () => {
    await symbolIndex();
    expect(fetchMock.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
  });

  it("resolveSymbols: 이름·거래소를 붙이고 없는 종목은 unknown으로 (#51)", async () => {
    const picked = [{ market: "US", symbol: "AAPL" }, { market: "US", symbol: "ZZZZZ" }, { market: "KR", symbol: "100000" }];
    expect(await resolveSymbols(picked)).toEqual({
      watchlist: [
        { market: "US", symbol: "AAPL", name: "애플", exchange: "NAS" },
        { market: "KR", symbol: "100000", name: "삼성전자" },
      ],
      unknown: [{ market: "US", symbol: "ZZZZZ" }],
    });
  });

  it("resolveSymbols: 색인을 못 받으면 코드만으로 조회하게 한다", async () => {
    fetchMock.mockImplementation(async () => new Response("down", { status: 503 }));
    expect(await resolveSymbols([{ market: "US", symbol: "AAPL" }])).toEqual({
      watchlist: [{ market: "US", symbol: "AAPL", name: "AAPL" }],
      unknown: [],
    });
  });
});
