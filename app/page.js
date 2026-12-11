import { Suspense } from "react";
import { getUser } from "@/lib/supabase/server";
import Dashboard from "./components/dashboard";
import { deployVersion } from "@/lib/version";

async function UserDashboard() {
  const user = await getUser(); // proxy.js가 비로그인 요청은 /login 으로 보낸다
  // getUser가 쿠키를 읽어 이 컴포넌트는 요청 시 렌더링되므로, 환경 변수도 런타임 값을 읽는다
  return <Dashboard email={user?.email} version={deployVersion()} />;
}

export default function Home() {
  return (
    <Suspense fallback={null}>
      <UserDashboard />
    </Suspense>
  );
}
