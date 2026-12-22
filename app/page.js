import { Suspense } from "react";
import { getUser } from "@/lib/supabase/server";
import Dashboard from "./components/dashboard";
import { deployVersion } from "@/lib/version";

async function UserDashboard() {
  const user = await getUser(); // null이면 공용 지수만 보여주는 로그아웃 화면 (#42)
  // getUser가 쿠키를 읽어 이 컴포넌트는 요청 시 렌더링되므로, 환경 변수도 런타임 값을 읽는다
  return <Dashboard guest={!user} email={user?.email} version={deployVersion()} />;
}

export default function Home() {
  return (
    <Suspense fallback={null}>
      <UserDashboard />
    </Suspense>
  );
}
