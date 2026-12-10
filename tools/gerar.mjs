// Gera o código de convite da turma, o SQL do Supabase e os ícones.
// Uso: node tools/gerar.mjs https://site/amigo-secreto/ "Nome da turma"
// Rodar de novo e aplicar o SQL apaga a turma inteira e troca o convite.
import { randomBytes, createHash } from 'node:crypto';
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';

const [base, turma = 'Amigo secreto'] = process.argv.slice(2);
if (!base) { console.error('Informe o endereço do site.'); process.exit(1); }

const convite = randomBytes(6).toString('base64url');
const hash = createHash('sha256').update(convite).digest('hex');

mkdirSync('privado', { recursive: true });
writeFileSync('privado/convite.txt', `Link de convite da turma (mande no grupo):\n${base}?c=${convite}\n`);

writeFileSync('privado/supabase.sql', `-- Amigo Secreto: cole tudo no SQL Editor do Supabase e rode uma vez.
-- Atenção: apaga a turma que existir.
drop function if exists amigo_ok(int, text), amigo_estado(), amigo_salvar_perfil(int, text, jsonb),
  amigo_salvar_evento(int, text, jsonb), amigo_perguntar(int, text, int, text), amigo_responder(int, text, bigint, text),
  amigo_h(text), amigo_org(), amigo_entrar(text, text, text, text), amigo_login(text, text), amigo_sortear(int, text),
  amigo_desfazer(int, text), amigo_meu_amigo(int, text), amigo_remover(int, text, int);
drop table if exists amigo_recados, amigo_perfis, amigo_pessoas, amigo_evento cascade;

create table amigo_pessoas (
  id int generated always as identity primary key,
  nome text not null,
  hash text not null,
  dados jsonb not null default '{}',
  tira int references amigo_pessoas(id)
);
create unique index amigo_pessoas_nome on amigo_pessoas (lower(nome));
create table amigo_evento (
  id int primary key default 1 check (id = 1),
  dados jsonb not null default '{}',
  convite text not null,
  sorteado boolean not null default false
);
create table amigo_recados (
  id bigint generated always as identity primary key,
  para int not null references amigo_pessoas(id) on delete cascade,
  texto text not null,
  resposta text,
  criado timestamptz not null default now()
);
alter table amigo_pessoas enable row level security;
alter table amigo_evento enable row level security;
alter table amigo_recados enable row level security;

insert into amigo_evento (dados, convite) values (jsonb_build_object('nome', '${turma.replace(/'/g, "''")}'), '${hash}');

create function amigo_h(t text) returns text language sql immutable as $$
  select encode(sha256(convert_to(t, 'UTF8')), 'hex');
$$;

create function amigo_ok(p_id int, p_token text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from amigo_pessoas where id = p_id and hash = amigo_h(lower(nome) || ':' || p_token));
$$;

-- Quem entrou primeiro organiza.
create function amigo_org() returns int language sql stable security definer set search_path = public as $$
  select min(id) from amigo_pessoas;
$$;

create function amigo_estado() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'evento', (select dados from amigo_evento),
    'sorteado', (select sorteado from amigo_evento),
    'org', amigo_org(),
    'pessoas', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'dados', dados) order by id) from amigo_pessoas), '[]'::jsonb),
    'recados', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'para', para, 'texto', texto, 'resposta', resposta) order by id) from amigo_recados), '[]'::jsonb)
  );
$$;

create function amigo_entrar(p_convite text, p_nome text, p_token text, p_cor text) returns int
language plpgsql security definer set search_path = public as $$
declare v_nome text := trim(p_nome); v_id int;
begin
  if not exists (select 1 from amigo_evento where convite = amigo_h(p_convite)) then raise exception 'Convite inválido. Peça o link de novo.'; end if;
  if (select sorteado from amigo_evento) then raise exception 'O sorteio já aconteceu. Não dá mais pra entrar.'; end if;
  if length(v_nome) not between 1 and 30 then raise exception 'Nome vazio ou longo demais'; end if;
  if length(p_token) <> 64 then raise exception 'Senha inválida'; end if;
  if (select count(*) from amigo_pessoas) >= 40 then raise exception 'A turma está cheia'; end if;
  if exists (select 1 from amigo_pessoas where lower(nome) = lower(v_nome)) then
    raise exception 'Já tem alguém com esse nome. Use outro, ou entre com a sua senha.';
  end if;
  insert into amigo_pessoas (nome, hash, dados)
    values (v_nome, amigo_h(lower(v_nome) || ':' || p_token), jsonb_build_object('nome', v_nome, 'cor', left(p_cor, 9)))
    returning id into v_id;
  return v_id;
end $$;

create function amigo_login(p_nome text, p_token text) returns int
language plpgsql stable security definer set search_path = public as $$
declare v_id int;
begin
  select id into v_id from amigo_pessoas
    where lower(nome) = lower(trim(p_nome)) and hash = amigo_h(lower(nome) || ':' || p_token);
  if v_id is null then raise exception 'Nome ou senha não conferem'; end if;
  return v_id;
end $$;

create function amigo_salvar_perfil(p_id int, p_token text, p_dados jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not amigo_ok(p_id, p_token) then raise exception 'Entre de novo com a sua senha'; end if;
  if length(p_dados::text) > 8000 then raise exception 'Perfil grande demais'; end if;
  update amigo_pessoas set dados = p_dados || jsonb_build_object('nome', nome) where id = p_id;
end $$;

create function amigo_salvar_evento(p_id int, p_token text, p_dados jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_id <> amigo_org() or not amigo_ok(p_id, p_token) then raise exception 'Só quem organiza muda isso'; end if;
  if length(p_dados::text) > 2000 then raise exception 'Texto grande demais'; end if;
  update amigo_evento set dados = p_dados where id = 1;
end $$;

-- A pergunta não guarda quem fez.
create function amigo_perguntar(p_id int, p_token text, p_para int, p_texto text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not amigo_ok(p_id, p_token) then raise exception 'Entre de novo com a sua senha'; end if;
  if p_para = p_id then raise exception 'Pergunte para outra pessoa'; end if;
  if length(trim(p_texto)) = 0 or length(p_texto) > 280 then raise exception 'Pergunta vazia ou longa demais'; end if;
  if (select count(*) from amigo_recados where para = p_para) >= 30 then raise exception 'Essa pessoa já recebeu perguntas demais'; end if;
  insert into amigo_recados (para, texto) values (p_para, trim(p_texto));
end $$;

create function amigo_responder(p_id int, p_token text, p_recado bigint, p_resposta text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not amigo_ok(p_id, p_token) then raise exception 'Entre de novo com a sua senha'; end if;
  if length(p_resposta) > 280 then raise exception 'Resposta longa demais'; end if;
  update amigo_recados set resposta = nullif(trim(p_resposta), '') where id = p_recado and para = p_id;
end $$;

-- Sorteio em roda única: ninguém tira a si mesmo.
create function amigo_sortear(p_id int, p_token text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_id <> amigo_org() or not amigo_ok(p_id, p_token) then raise exception 'Só quem organiza sorteia'; end if;
  if (select sorteado from amigo_evento) then raise exception 'O sorteio já aconteceu'; end if;
  if (select count(*) from amigo_pessoas) < 3 then raise exception 'Precisa de pelo menos 3 pessoas na roda'; end if;
  with roda as materialized (
    select id, row_number() over (order by random()) as n, count(*) over () as total from amigo_pessoas
  )
  update amigo_pessoas p set tira = prox.id
    from roda eu join roda prox on prox.n = eu.n % eu.total + 1
    where eu.id = p.id;
  update amigo_evento set sorteado = true where id = 1;
end $$;

create function amigo_desfazer(p_id int, p_token text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_id <> amigo_org() or not amigo_ok(p_id, p_token) then raise exception 'Só quem organiza desfaz'; end if;
  update amigo_pessoas set tira = null where true;
  update amigo_evento set sorteado = false where id = 1;
end $$;

create function amigo_meu_amigo(p_id int, p_token text) returns int
language plpgsql stable security definer set search_path = public as $$
begin
  if not amigo_ok(p_id, p_token) then raise exception 'Entre de novo com a sua senha'; end if;
  return (select tira from amigo_pessoas where id = p_id);
end $$;

create function amigo_remover(p_id int, p_token text, p_quem int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_id <> amigo_org() or not amigo_ok(p_id, p_token) then raise exception 'Só quem organiza tira alguém'; end if;
  if (select sorteado from amigo_evento) then raise exception 'Desfaça o sorteio antes'; end if;
  if p_quem = p_id then raise exception 'Você organiza, não dá pra sair'; end if;
  delete from amigo_pessoas where id = p_quem;
end $$;

revoke execute on function amigo_h(text), amigo_ok(int, text), amigo_org() from public, anon, authenticated;
grant execute on function amigo_estado(), amigo_entrar(text, text, text, text), amigo_login(text, text),
  amigo_salvar_perfil(int, text, jsonb), amigo_salvar_evento(int, text, jsonb), amigo_perguntar(int, text, int, text),
  amigo_responder(int, text, bigint, text), amigo_sortear(int, text), amigo_desfazer(int, text),
  amigo_meu_amigo(int, text), amigo_remover(int, text, int) to anon;
`);

// Ícone: bolinha de sorteio rosa sobre amarelo.
function icone(t) {
  const px = Buffer.alloc(t * (t * 4 + 1));
  const c = t / 2;
  for (let y = 0; y < t; y++) {
    for (let x = 0; x < t; x++) {
      let cor = [0xff, 0xc6, 0x2e];
      if (Math.hypot(x - c, y - c) < t * 0.33) cor = [0xd1, 0x1f, 0x5c];
      if (Math.hypot(x - c, y - c) < t * 0.18) cor = [0xff, 0xff, 0xff];
      px.set([...cor, 255], y * (t * 4 + 1) + 1 + x * 4);
    }
  }
  const bloco = (tipo, dados) => {
    const corpo = Buffer.concat([Buffer.from(tipo), dados]);
    const tam = Buffer.alloc(4); tam.writeUInt32BE(dados.length);
    const soma = Buffer.alloc(4); soma.writeUInt32BE(crc32(corpo));
    return Buffer.concat([tam, corpo, soma]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(t, 0); ihdr.writeUInt32BE(t, 4); ihdr.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), bloco('IHDR', ihdr), bloco('IDAT', deflateSync(px)), bloco('IEND', Buffer.alloc(0))]);
}
mkdirSync('icons', { recursive: true });
for (const t of [192, 512]) writeFileSync(`icons/icon-${t}.png`, icone(t));

console.log('Pronto: icons/, privado/convite.txt e privado/supabase.sql');
