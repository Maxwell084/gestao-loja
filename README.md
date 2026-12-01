# Gestão da Loja — sincronizado na nuvem

Starter de gestão para comércio com interface responsiva e Supabase: login, produtos, movimentações de estoque, vendas simples, despesas e sincronização realtime.

## Arquivos
- `index.html`: interface
- `style.css`: visual
- `app.js`: funções do sistema
- `supabase.sql`: tabelas, RLS e realtime
- `config.example.js`: modelo de configuração

## Configuração
1. Crie um projeto Supabase.
2. No Supabase, abra SQL Editor e execute `supabase.sql`.
3. Em Authentication > Users, crie usuários com email/senha para quem vai acessar.
4. Copie `config.example.js` para `config.js` e preencha URL e anon/public key em Project Settings > API.
5. Não publique `config.js` com credenciais privadas. A chave anon/public é feita para o frontend, mas a segurança depende das policies RLS.
6. Publique a pasta em GitHub Pages ou outro host estático HTTPS.

## Observações importantes
- Este é um MVP inicial; valide antes de usar no caixa real.
- A venda registra o cabeçalho, itens e movimentos em chamadas separadas; em uso comercial, recomendamos trocar por uma função transacional RPC para evitar registros parciais.
- O sistema ainda não implementa fechamento formal de caixa, permissões por função, edição completa de produtos, relatórios avançados, nem integração fiscal/maquininha.
- As políticas atuais compartilham os dados entre todos os usuários autenticados. Para vários comércios/filiais, é preciso adicionar isolamento por loja e políticas RLS específicas.
- Faça backups periódicos.
