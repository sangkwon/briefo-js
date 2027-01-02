-- 안드로이드 위젯 연결 (#82). 일회용 코드(login_codes)로 연결하고, 기기마다 읽기 전용 토큰을 따로 준다.
-- 메뉴바 토큰(swiftbar_tokens)과 별개라 위젯을 연결하거나 해제해도 메뉴바는 끊기지 않는다.
-- 원문은 저장하지 않고 SHA-256 해시만 서버 전용으로 저장한다.
create table if not exists public.widget_devices (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  token_hash    text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  name          text not null check (char_length(name) between 1 and 40),
  connected_at  timestamptz not null default now()
);

create index if not exists widget_devices_user_idx on public.widget_devices (user_id, connected_at desc);

alter table public.widget_devices enable row level security;
revoke all on public.widget_devices from public, anon, authenticated;
grant all on public.widget_devices to service_role;
