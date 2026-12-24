-- Sistema de repasses · Clínica Veterinária Melhor Amigo
-- Cada coleção é uma tabela com id próprio (chave primária: impede registros duplicados)
-- e os dados do registro em JSONB. Valores em centavos (inteiros).

create table public.perfis (
  user_id uuid primary key references auth.users(id) on delete cascade,
  nome text not null,
  email text,
  papel text not null check (papel in ('admin','operador','leitor')),
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);

create or replace function public.papel_atual() returns text
language sql stable security definer set search_path = '' as $$
  select papel from public.perfis where user_id = auth.uid() and ativo
$$;

create or replace function public.tocar() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.atualizado_em := now();
  new.atualizado_por := auth.uid();
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['prestadores','categorias','servicos','pagamentos','fechamentos','historico','config'] loop
    execute format('create table public.%I (
      id text primary key check (length(id) between 1 and 80),
      data jsonb not null check (jsonb_typeof(data) = ''object''),
      atualizado_em timestamptz not null default now(),
      atualizado_por uuid default auth.uid()
    )', t);
    execute format('create trigger tocar before insert or update on public.%I for each row execute function public.tocar()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy ler on public.%I for select to authenticated using (public.papel_atual() is not null)', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('alter publication supabase_realtime add table public.%I', t);
  end loop;
end $$;

-- Quem pode gravar
create policy gravar on public.prestadores for insert to authenticated with check (public.papel_atual() in ('admin','operador'));
create policy alterar on public.prestadores for update to authenticated using (public.papel_atual() in ('admin','operador'));
create policy apagar on public.prestadores for delete to authenticated using (public.papel_atual() = 'admin');

create policy gravar on public.servicos for insert to authenticated with check (public.papel_atual() in ('admin','operador'));
create policy alterar on public.servicos for update to authenticated using (public.papel_atual() in ('admin','operador'));
create policy apagar on public.servicos for delete to authenticated using (public.papel_atual() = 'admin');

create policy gravar on public.pagamentos for insert to authenticated with check (public.papel_atual() in ('admin','operador'));
create policy alterar on public.pagamentos for update to authenticated using (public.papel_atual() = 'admin');
-- pagamentos nunca são apagados: o estorno marca o registro

do $$
declare t text;
begin
  foreach t in array array['categorias','fechamentos','config'] loop
    execute format('create policy gravar on public.%I for insert to authenticated with check (public.papel_atual() = ''admin'')', t);
    execute format('create policy alterar on public.%I for update to authenticated using (public.papel_atual() = ''admin'')', t);
    execute format('create policy apagar on public.%I for delete to authenticated using (public.papel_atual() = ''admin'')', t);
  end loop;
end $$;

-- Histórico: só acrescenta, ninguém altera nem apaga
create policy gravar on public.historico for insert to authenticated
  with check (public.papel_atual() in ('admin','operador'));

alter table public.perfis enable row level security;
create policy ler on public.perfis for select to authenticated using (public.papel_atual() is not null);
revoke all on public.perfis from anon;

-- Período fechado não aceita lançamento, alteração nem exclusão (proteção no banco, não só na tela)
create or replace function public.trava_periodo() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op in ('UPDATE','DELETE') and exists (select 1 from public.fechamentos f where f.id = old.data->>'periodo' and f.data->>'status' = 'fechado') then
    raise exception 'O período do acerto % está fechado. O administrador precisa reabrir.', old.data->>'periodo';
  end if;
  if tg_op in ('INSERT','UPDATE') and exists (select 1 from public.fechamentos f where f.id = new.data->>'periodo' and f.data->>'status' = 'fechado') then
    raise exception 'O período do acerto % está fechado. O administrador precisa reabrir.', new.data->>'periodo';
  end if;
  return coalesce(new, old);
end $$;
create trigger trava_periodo before insert or update or delete on public.servicos for each row execute function public.trava_periodo();

-- Pagamento: valor positivo e acerto informado
alter table public.pagamentos add constraint pagamento_valido check ((data->>'valor')::bigint > 0 and data ? 'key' and data ? 'prestadorId');
-- Serviço: repasse sempre preenchido e não negativo
alter table public.servicos add constraint servico_valido check ((data->>'repasse')::bigint >= 0 and data ? 'periodo' and data ? 'prestadorId');

-- Atualização parcial de um registro (mantém os outros campos)
create or replace function public.mesclar(tabela text, rid text, patch jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
declare n int;
begin
  if tabela not in ('prestadores','categorias','servicos','pagamentos','fechamentos','config') then
    raise exception 'tabela inválida';
  end if;
  execute format('update public.%I set data = data || $1 where id = $2', tabela) using patch, rid;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Registro não encontrado ou sem permissão'; end if;
end $$;
revoke all on function public.mesclar(text, text, jsonb) from anon, public;
grant execute on function public.mesclar(text, text, jsonb) to authenticated;
revoke all on function public.papel_atual() from anon, public;
grant execute on function public.papel_atual() to authenticated;

-- Comprovantes de pagamento (arquivos privados)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('comprovantes', 'comprovantes', false, 20971520, array['image/png','image/jpeg','image/webp','image/heic','application/pdf']);
create policy comprovante_ler on storage.objects for select to authenticated using (bucket_id = 'comprovantes' and public.papel_atual() is not null);
create policy comprovante_enviar on storage.objects for insert to authenticated with check (bucket_id = 'comprovantes' and public.papel_atual() in ('admin','operador'));

create index servicos_periodo on public.servicos ((data->>'periodo'));
create index servicos_prestador on public.servicos ((data->>'prestadorId'));
create index pagamentos_acerto on public.pagamentos ((data->>'key'));

-- Funções internas não ficam expostas
revoke execute on function public.trava_periodo() from public, anon, authenticated;
revoke execute on function public.tocar() from public, anon, authenticated;

-- Atendimento com vários serviços: grava tudo junto ou nada
create or replace function public.salvar_lote(tabela text, linhas jsonb, remover text[] default '{}') returns void
language plpgsql security invoker set search_path = '' as $$
declare r jsonb; n int; qtd int := coalesce(array_length(remover, 1), 0);
begin
  if tabela <> 'servicos' then raise exception 'tabela inválida'; end if;
  if jsonb_typeof(linhas) <> 'array' or jsonb_array_length(linhas) > 30 or (jsonb_array_length(linhas) = 0 and qtd = 0) then
    raise exception 'Envie de 1 a 30 serviços por atendimento.';
  end if;
  if qtd > 0 then
    delete from public.servicos where id = any(remover);
    get diagnostics n = row_count;
    if n <> qtd then raise exception 'Seu acesso não permite remover serviços deste atendimento.'; end if;
  end if;
  for r in select value from jsonb_array_elements(linhas) loop
    insert into public.servicos (id, data) values (r->>'id', r->'data')
    on conflict (id) do update set data = excluded.data;
  end loop;
end $$;
revoke all on function public.salvar_lote(text, jsonb, text[]) from anon, public;
grant execute on function public.salvar_lote(text, jsonb, text[]) to authenticated;

-- Exame do prestador rodado na clínica: repasse negativo (desconta do que a clínica paga)
alter table public.servicos drop constraint servico_valido;
alter table public.servicos add constraint servico_valido check (
  data ? 'periodo' and data ? 'prestadorId' and (
    ((data->>'regra') is distinct from 'desconto' and (data->>'repasse')::bigint >= 0)
    or ((data->>'regra') = 'desconto' and (data->>'repasse')::bigint < 0 and (data->>'clinica')::bigint = -(data->>'repasse')::bigint)
  )
);
