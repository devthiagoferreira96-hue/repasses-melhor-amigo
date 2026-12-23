# Clínica Veterinária Melhor Amigo · Repasses

Sistema de gestão dos repasses aos prestadores (plantonistas e TH VET): lançamento de serviços com cálculo automático, acertos quinzenais dos dias 1 e 15, pagamentos parciais com comprovante, histórico e relatórios em PDF e Excel.

## Como funciona

- **Telas:** hospedadas no GitHub Pages (esta pasta). Podem ser instaladas como aplicativo no Android, iPhone, Windows e Mac.
- **Dados:** banco PostgreSQL no Supabase (projeto `repasses-melhor-amigo`, região São Paulo). Todos os aparelhos usam o mesmo banco, em tempo real.
- **Login:** e-mail e senha cadastrados pelo administrador. Ninguém cria conta sozinho.

## Segurança

- As permissões valem dentro do banco (Row Level Security), não só na tela: operador lança serviços e pagamentos; só o administrador altera regras, fecha e reabre períodos, estorna pagamentos e exclui registros; leitor só consulta.
- Período fechado não aceita lançamento, alteração nem exclusão (trava no próprio banco).
- Histórico de alterações só recebe novos registros: ninguém altera nem apaga.
- Cada registro tem chave única: salvar duas vezes não duplica.
- A chave em `db.js` é a chave **pública** do Supabase; ela não dá acesso aos dados sem login.

## Arquivos

| Arquivo | O que é |
|---|---|
| `index.html`, `app.js` | Telas e regras de uso |
| `core.js` | Cálculos de repasse e períodos de acerto |
| `db.js` | Conexão com o Supabase |
| `sw.js`, `manifest.webmanifest`, `icones/` | Instalação como aplicativo |
| `supabase/` | Estrutura do banco, regras iniciais e função de usuários |
