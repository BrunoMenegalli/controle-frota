# BM Sistemas — regras do projeto

Leia antes de mexer no código ou no banco. O repositório é público: nada que identifique a empresa ou as pessoas entra no código. Dados só no banco.

## O que é
App de frota, máquinas, almoxarifado e fábrica. Dono: Bruno (CPF).
A empresa que usa o sistema é cliente, com os dados separados.

## Quem pode o quê
- Só o administrador (Bruno) altera algo depois de lançado.
- Os outros usuários só abrem OS nova; a OS só fecha com a assinatura do Bruno.
- Assistente: vê valores e OS fechadas, sem alterar.

## Revisões
- Veículos: a cada 10.000 km ou 1 ano. Máquinas: a cada 500 h ou 1 ano.
- Todo lançamento de revisão já deixa a próxima calculada.

## Documentos
- Arquivo enviado fica dentro da OS aberta, para ver e exportar.
- PDF da OS: uma página, fundo branco.
- Recibo: o pagador é o Bruno, não a empresa.

## Lançamento privado
- Lançamento marcado como privado: só o administrador vê o registro, o valor e os arquivos.
- A regra vale no banco, não só na tela (`supabase/lancamento-privado.sql`).


## Endereço
- O app é publicado em https://bm.beltem.com.br; o endereço antigo do GitHub Pages redireciona para ele.
- O arquivo CNAME tem que ficar no main: o gh-pages é espelho do main, e sem esse arquivo o domínio sai do ar.
