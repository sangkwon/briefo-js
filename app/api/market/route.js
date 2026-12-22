import { io } from "next/cache";
import { marketSections } from "@/lib/market";
import { PUBLIC_CACHE_HEADERS } from "@/lib/public-cache";

export const maxDuration = 60;

// 로그아웃 상태 대시보드 데이터 (#42): 모두에게 같은 지수·지표만. 관심종목은 들어가지 않는다.
export async function GET() {
  await io(); // 빌드 때 프리렌더하지 않고 요청 시 조회한다
  const data = await marketSections();
  return Response.json({ asOf: new Date().toISOString(), ...data }, { headers: PUBLIC_CACHE_HEADERS });
}
