-- SwiftBar 전용 읽기 토큰. 원문은 저장하지 않고 SHA-256 해시만 서버 전용으로 저장한다.
create table if not exists public.swiftbar_tokens (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  token_hash  text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  created_at  timestamptz not null default now()
);

alter table public.swiftbar_tokens enable row level security;
revoke all on public.swiftbar_tokens from public, anon, authenticated;
grant all on public.swiftbar_tokens to service_role;
