// Gera os 8 links pessoais, o sorteio cifrado (sorteio.js) e o SQL do Supabase.
// Uso: node tools/gerar.mjs https://usuario.github.io/amigo-secreto/
// Rodar de novo troca todos os links e refaz o sorteio.
import { randomBytes, createHash, createCipheriv, randomInt } from 'node:crypto';
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';

const N = 8;
const base = process.argv[2];
if (!base) { console.error('Informe o endereço do site.'); process.exit(1); }

const sha = (s) => createHash('sha256').update(s).digest();
const hex = (s) => sha(s).toString('hex');

// Chaves: uma por participante. Só aparecem nos links.
const chaves = Array.from({ length: N }, (_, i) => `${i + 1}-${randomBytes(16).toString('base64url')}`);

// Sorteio em um ciclo só: ninguém tira a si mesmo e a revelação fecha a roda.
const ordem = Array.from({ length: N }, (_, i) => i + 1);
for (let i = N - 1; i > 0; i--) { const j = randomInt(i + 1); [ordem[i], ordem[j]] = [ordem[j], ordem[i]]; }
const tirou = {};
ordem.forEach((slot, i) => { tirou[slot] = ordem[(i + 1) % N]; });

// Cada resultado é cifrado com a chave do próprio participante.
const sorteio = {};
chaves.forEach((chave, i) => {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', sha('sorteio:' + chave), iv);
  const ct = Buffer.concat([c.update(String(tirou[i + 1])), c.final(), c.getAuthTag()]);
  sorteio[i + 1] = iv.toString('base64url') + '.' + ct.toString('base64url');
});
writeFileSync('sorteio.js', `// Resultado do sorteio, cifrado. Cada pessoa só abre o seu.\nwindow.SORTEIO = ${JSON.stringify(sorteio, null, 2)};\n`);

mkdirSync('privado', { recursive: true });
writeFileSync('privado/links.txt',
  chaves.map((k, i) => `Link ${i + 1}${i === 0 ? ' (organizador)' : ''}: ${base}?k=${k}`).join('\n') + '\n');

// O banco guarda só o hash do token de cada participante.
const valores = chaves.map((k, i) => `(${i + 1}, '${hex(hex('auth:' + k))}')`).join(',\n  ');
writeFileSync('privado/supabase.sql', `-- Amigo Secreto: cole tudo no SQL Editor do Supabase e rode uma vez.
create table if not exists amigo_perfis (
  slot int primary key check (slot between 1 and ${N}),
  hash text not null,
  dados jsonb not null default '{}'
);
create table if not exists amigo_evento (
  id int primary key default 1 check (id = 1),
  dados jsonb not null default '{}'
);
create table if not exists amigo_recados (
  id bigint generated always as identity primary key,
  para int not null references amigo_perfis(slot),
  texto text not null,
  resposta text,
  criado timestamptz not null default now()
);
alter table amigo_perfis enable row level security;
alter table amigo_evento enable row level security;
alter table amigo_recados enable row level security;

insert into amigo_perfis (slot, hash) values
  ${valores}
on conflict (slot) do update set hash = excluded.hash;
insert into amigo_evento (id) values (1) on conflict do nothing;

create or replace function amigo_ok(p_slot int, p_token text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from amigo_perfis
    where slot = p_slot and hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex'));
$$;

create or replace function amigo_estado() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'evento', (select dados from amigo_evento where id = 1),
    'perfis', (select jsonb_agg(jsonb_build_object('slot', slot, 'dados', dados) order by slot) from amigo_perfis),
    'recados', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'para', para, 'texto', texto, 'resposta', resposta) order by id) from amigo_recados), '[]'::jsonb)
  );
$$;

create or replace function amigo_salvar_perfil(p_slot int, p_token text, p_dados jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not amigo_ok(p_slot, p_token) then raise exception 'Link inválido'; end if;
  if length(p_dados::text) > 8000 then raise exception 'Perfil grande demais'; end if;
  update amigo_perfis set dados = p_dados where slot = p_slot;
end $$;

create or replace function amigo_salvar_evento(p_slot int, p_token text, p_dados jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_slot <> 1 or not amigo_ok(p_slot, p_token) then raise exception 'Só o organizador muda isso'; end if;
  if length(p_dados::text) > 2000 then raise exception 'Texto grande demais'; end if;
  update amigo_evento set dados = p_dados where id = 1;
end $$;

-- A pergunta não guarda quem fez.
create or replace function amigo_perguntar(p_slot int, p_token text, p_para int, p_texto text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not amigo_ok(p_slot, p_token) then raise exception 'Link inválido'; end if;
  if p_para = p_slot then raise exception 'Pergunte para outra pessoa'; end if;
  if length(trim(p_texto)) = 0 or length(p_texto) > 280 then raise exception 'Pergunta vazia ou longa demais'; end if;
  if (select count(*) from amigo_recados where para = p_para) >= 30 then raise exception 'Essa pessoa já recebeu perguntas demais'; end if;
  insert into amigo_recados (para, texto) values (p_para, trim(p_texto));
end $$;

create or replace function amigo_responder(p_slot int, p_token text, p_id bigint, p_resposta text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not amigo_ok(p_slot, p_token) then raise exception 'Link inválido'; end if;
  if length(p_resposta) > 280 then raise exception 'Resposta longa demais'; end if;
  update amigo_recados set resposta = nullif(trim(p_resposta), '') where id = p_id and para = p_slot;
end $$;

revoke execute on function amigo_ok(int, text) from public, anon, authenticated;
grant execute on function amigo_estado(), amigo_salvar_perfil(int, text, jsonb), amigo_salvar_evento(int, text, jsonb),
  amigo_perguntar(int, text, int, text), amigo_responder(int, text, bigint, text) to anon;
`);

// Ícone: papel creme com fita vermelha em cruz e nó verde.
function icone(t) {
  const px = Buffer.alloc(t * (t * 4 + 1));
  const fita = t * 0.11, c = t / 2;
  for (let y = 0; y < t; y++) {
    px[y * (t * 4 + 1)] = 0;
    for (let x = 0; x < t; x++) {
      let cor = [0xef, 0xe4, 0xcf];
      if (Math.abs(x - c) < fita || Math.abs(y - c) < fita) cor = [0xb8, 0x33, 0x22];
      if (Math.hypot(x - c, y - c) < t * 0.17) cor = [0x1f, 0x4d, 0x3a];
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

console.log('Pronto: sorteio.js, icons/, privado/links.txt e privado/supabase.sql');
