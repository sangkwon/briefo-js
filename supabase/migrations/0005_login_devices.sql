-- 일회용 코드로 로그인한 기기 목록과 기기별 연결 해제.
-- 세션이 지워지면(로그아웃, 연결 해제, 계정 삭제) 행도 함께 지워져 끊긴 기기가 목록에 남지 않는다.
create table if not exists public.login_devices (
  session_id    uuid primary key references auth.sessions (id) on delete cascade,
  user_id       uuid not null references auth.users (id) on delete cascade,
  name          text not null check (char_length(name) <= 40),
  connected_at  timestamptz not null default now()
);

create index if not exists login_devices_user_idx on public.login_devices (user_id, connected_at desc);

alter table public.login_devices enable row level security;
revoke all on public.login_devices from public, anon, authenticated;
grant all on public.login_devices to service_role;

-- 본인 기기의 세션을 끝낸다. 갱신 토큰도 함께 지워지므로 그 기기는 남은 액세스 토큰이 만료되면 로그아웃된다.
-- service_role은 auth.sessions를 지울 수 없어 security definer로 두고, 실행은 service_role만 허용한다.
-- 목록에 있는 기기만 지운다. 지웠으면 true
create or replace function public.revoke_login_device(p_user_id uuid, p_session_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from auth.sessions s
  using public.login_devices d
  where d.session_id = p_session_id
    and d.user_id = p_user_id
    and s.id = d.session_id
    and s.user_id = d.user_id;
  return found;
end;
$$;

revoke all on function public.revoke_login_device(uuid, uuid) from public, anon, authenticated;
grant execute on function public.revoke_login_device(uuid, uuid) to service_role;
