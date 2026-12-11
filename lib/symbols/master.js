// KIS 종목 마스터 파일(dws.co.kr) 파싱. 국내 .mst는 고정 길이(CP949), 해외 .cod는 탭 구분(CP949)이다.
// 파일은 zip(항목 하나)으로 배포된다.
import { inflateRawSync } from "node:zlib";
import { KR_CODE, US_SYMBOL } from "../catalog";

export const MASTER_BASE = "https://new.real.download.dws.co.kr/common/master";
export const KR_FILES = [
  { file: "kospi_code.mst", tail: 227 },
  { file: "kosdaq_code.mst", tail: 221 },
];
export const US_FILES = ["nasmst.cod", "nysmst.cod", "amsmst.cod"];

/** 항목 하나짜리 zip에서 첫 항목의 내용을 꺼낸다 (저장 방식 0: 무압축, 8: deflate) */
export function unzipFirst(buf) {
  const b = Buffer.from(buf);
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 22 - 0xffff); i--) {
    if (b.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("zip: 끝 레코드 없음");
  const cd = b.readUInt32LE(eocd + 16);
  if (b.readUInt32LE(cd) !== 0x02014b50) throw new Error("zip: 중앙 디렉터리 없음");
  const method = b.readUInt16LE(cd + 10);
  const size = b.readUInt32LE(cd + 20);
  const local = b.readUInt32LE(cd + 42);
  if (b.readUInt32LE(local) !== 0x04034b50) throw new Error("zip: 로컬 헤더 없음");
  const start = local + 30 + b.readUInt16LE(local + 26) + b.readUInt16LE(local + 28);
  const data = b.subarray(start, start + size);
  if (method === 0) return data;
  if (method === 8) return inflateRawSync(data);
  throw new Error(`zip: 지원하지 않는 압축 방식 ${method}`);
}

const cp949 = () => new TextDecoder("euc-kr");

function lines(buf) {
  const out = [];
  let s = 0;
  for (let i = 0; i <= buf.length; i++) {
    if (i === buf.length || buf[i] === 10) {
      let e = i;
      if (e > s && buf[e - 1] === 13) e--;
      if (e > s) out.push(buf.subarray(s, e));
      s = i + 1;
    }
  }
  return out;
}

// 관심종목에 넣을 수 있는 국내 증권 그룹: 주식, ETF, 리츠, 인프라·선박 펀드, DR, 외국주식 등.
// 수익증권(BC), 신주인수권(SW), ETN(EN, 코드 7자리)은 뺀다.
const KR_SKIP = new Set(["BC", "SW", "EN"]);

/** 국내 마스터: 줄 끝 tail 바이트가 고정 필드, 앞부분이 단축코드(9) + 표준코드(12) + 한글명 */
export function parseKrMaster(buf, tail) {
  const dec = cp949();
  const out = [];
  for (const L of lines(buf)) {
    if (L.length <= tail + 21) continue;
    const symbol = L.subarray(0, 9).toString("latin1").trim();
    const group = L.subarray(L.length - tail, L.length - tail + 2).toString("latin1");
    if (!KR_CODE.test(symbol) || KR_SKIP.has(group)) continue;
    const name = dec.decode(L.subarray(21, L.length - tail)).trim();
    if (name) out.push({ market: "KR", symbol, name, group });
  }
  return out;
}

/** 해외 마스터(탭 구분): [2] 거래소(NAS·NYS·AMS), [4] 심볼, [6] 한글명, [7] 영문명, [8] 구분(1 지수, 2 주식, 3 ETP, 4 워런트) */
export function parseUsMaster(buf) {
  const dec = cp949();
  const out = [];
  for (const L of lines(buf)) {
    const f = dec.decode(L).split("\t");
    if (f.length < 9) continue;
    const [, , exchange, , symbol, , nameKo, nameEn, type] = f.map((x) => x.trim());
    if ((type !== "2" && type !== "3") || !US_SYMBOL.test(symbol)) continue;
    out.push({ market: "US", symbol, name: nameKo || nameEn, nameEn, exchange, group: type === "3" ? "ETP" : "ST" });
  }
  return out;
}
