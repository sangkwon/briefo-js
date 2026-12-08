import { Suspense } from "react";
import { getUser } from "@/lib/supabase/server";
import Dashboard from "./components/dashboard";

async function UserDashboard() {
  const user = await getUser(); // proxy.js가 비로그인 요청은 /login 으로 보낸다
  return <Dashboard email={user?.email} />;
}

export default function Home() {
  return (
    <Suspense fallback={null}>
      <UserDashboard />
    </Suspense>
  );
}
