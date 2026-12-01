-- aplicado como migração frota_convites
create table if not exists public.frota_convites (
  token_hash text primary key, email text not null, criado_por text,
  criado_em timestamptz not null default now(), expira_em timestamptz not null, usado_em timestamptz);
alter table public.frota_convites enable row level security;
revoke all on public.frota_convites from anon, authenticated;
