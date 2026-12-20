# BM Sistemas — Controle de Frota

App web (PWA) para registrar revisões e manutenção da frota pelo celular: foto do horímetro/hodômetro, fotos da máquina, data, leitura, mecânico, custo, peças trocadas e observações. Uma aba por máquina, histórico com total gasto, compartilhamento (WhatsApp / menu do celular) e backup em arquivo.

- **Ordem de Serviço (OS)** estilo concessionária: numeração sequencial (OS 0001), entrada/saída, solicitante, mecânico (obrigatório), checklist por tipo de equipamento (OK / Não OK / N/A + observação), peças e serviços com valores, mão de obra, total, fotos e assinatura na tela (mecânico e responsável). Botão **Gerar PDF** (A4) para compartilhar ou imprimir.
- **Dados do equipamento**: ano, nº de série (máquinas), placa e chassi (veículos).
- **Documentos e vencimentos** (CRLV, seguro, IPVA, tacógrafo, revisão, troca de óleo, NR-12, itens livres) por data e/ou horímetro/km, com status automático ou manual e **alertas** (abas, tela Alertas, aviso ao abrir o app).
- Tela inicial com todos os equipamentos e selos de alerta.
- **Proprietário** (nome livre; a lista se monta a partir dos equipamentos cadastrados) e **situação** (ativo, parado, vendido) por equipamento, com filtro por dono. Vendidos saem dos alertas.
- Aba **📄 Documentos**: quadro por proprietário com as cores de status (em dia, vence em breve, vencido, não possui, sem data) e exportação para planilha (CSV). Caminhões e pranchas já trazem ANTT/RNTRC e AET; status **Não possui** para itens que não se aplicam.
- **Recibo de pagamento** no painel de cada equipamento (ou a partir de uma OS): valor por extenso, recebedor (com CPF), pagador, cidade (repetem o último recibo), forma de pagamento, comprovante, assinatura na tela e PDF A4 para compartilhar ou imprimir. O valor do recibo não entra no "Total gasto" (evita somar duas vezes com a OS) e não é mascarado pelo PIN.
- Funciona offline e pode ser instalado na tela inicial.
- **Os dados ficam salvos no próprio aparelho** (IndexedDB do navegador). Use *Menu → Exportar backup* para guardar uma cópia ou passar para outro celular (*Importar backup*).

Fotos das máquinas: Wikimedia Commons — créditos e licenças em *Menu → Sobre e créditos das fotos* e em `CREDITOS.md`.

Ícone: monograma BM (fonte Outfit, SIL OFL, convertida em curvas) — fonte em `icons/src/`.


## Sincronização na nuvem (v2.2)

Com login (e-mail e senha), o celular e o computador passam a mostrar os mesmos equipamentos, OS, fotos, assinaturas e vencimentos. Os dados continuam em cache no aparelho (IndexedDB) e funcionam offline; ao reconectar, a fila é enviada.

Backend: projeto gratuito **Supabase** (`bm-sistemas`, região São Paulo). O script `supabase-setup.sql` documenta tabelas, RLS e o bucket privado `frota-media`. Um workflow (`supabase-keepalive.yml`) pinga a API toda segunda-feira para o projeto gratuito não pausar após 7 dias parado.

Acesso: só quem está em `frota_membros` com status ativo entra nos dados. O administrador (Bruno) libera ou bloqueia pessoas em **Gerenciar acessos**. Quem é bloqueado deixa de ver a frota na hora.

Valores (custos, mão de obra, peças, totais e notas fiscais) vêm mascarados como **R$ ****** para todo mundo, inclusive o administrador, até ele tocar em **Mostrar valores** e informar o PIN. A liberação vale só na sessão, cerca de 10 minutos, ou até fechar o app. Os valores reais não ficam no aparelho enquanto estão ocultos (só chegam depois do PIN, pela API). Membros nunca desbloqueiam. O PIN pode ser trocado em **Alterar PIN**. Documentos de nota fiscal continuam só para o administrador (placeholder com cadeado para os demais).

Menu **Aparelhos conectados** lista os dispositivos que já entraram, com horário de Belém, e permite apelido ou remoção.

Se esquecer a senha, use **Esqueci a senha**: chega um e-mail com link para **Criar nova senha** neste mesmo app.


## Permissões (v2.4)

- **Administrador:** cria, altera, exclui, importa e aprova tudo.
- **Membros:** veem tudo e só **criam OS nova**. Depois de lançada, a OS fica "Aguardando aprovação" e só o administrador altera.
- A OS só fica **Finalizada** quando o administrador toca em **✍️ Assinar e finalizar OS** e assina. A assinatura e a data saem no PDF.
- A regra vale no banco (Supabase), não só na tela (`supabase/permissoes-v2.4.sql`, já aplicado no projeto). Membros enviam fotos novas, mas não sobrescrevem nem apagam arquivos. Se um aparelho tentar gravar algo sem permissão, a alteração é descartada e o registro volta ao que está na nuvem.

## Almoxarifado (v2.5)

- Aba **📦 Almoxarifado**: itens com código (ALM-0001…), descrição, unidade, local/prateleira, estoque mínimo, aplicação, código do fabricante e foto. Saldo calculado pelas compras e saídas; aviso de itens abaixo do mínimo.
- **🛒 Lançar compra:** fornecedor, NF, itens, quantidade e valor (valores protegidos pelo PIN). Item digitado que não existe vira item novo automaticamente.
- **📤 Registrar saída:** quem retirou e para qual equipamento — a saída aparece também no histórico do equipamento.
- **🏷️ Etiquetas Zebra ZD220 (100 × 150 mm):** QR code + código de barras Code 128 + código e descrição. PDF (uma etiqueta por página) ou arquivo ZPL para enviar direto à impressora.
- A busca aceita leitor de código de barras/QR: ler o código e apertar Enter abre o item.
- Só o administrador lança compras e saídas (regra do banco em `supabase/permissoes-v2.4.sql`).
- QR code gerado por `lib/qrcode.js` (Kazuhiko Arase, licença MIT).

## Papel Assistente (v2.6)

- **Assistente:** lança e corrige equipamentos, documentos, revisões, OS, recibos, compras e saídas. Não vê custos, não finaliza OS, não altera OS finalizada e não exclui nada.
- Regras no banco em `supabase/papel-assistente.sql` (já aplicado). Em **Gerenciar acessos** dá para liberar como Membro ou Assistente.

## v3.21.0 — Documentos nas compras do almoxarifado
- Na compra do almoxarifado (no detalhe do item, toque na compra), o botão **📁 Documentos desta compra** guarda a nota fiscal, o comprovante de pagamento, o recibo, o orçamento e a garantia, para abrir, imprimir, compartilhar e baixar.
- Os arquivos ficam no próprio lançamento da compra (campo `arquivos`), como nos lançamentos privados. Nota, comprovante, recibo e orçamento só o administrador vê; garantia e outros a equipe também vê.
- Só o administrador anexa. O banco não mudou.

## v3.20.0 — Instalar o app em um toque
- Endereço novo: **https://bm.beltem.com.br**. O antigo (brunomenegalli.github.io/controle-frota) redireciona sozinho, e o QR das etiquetas já impressas continua valendo.
- **📲 Instalar o app** no menu: no celular e no tablet Android e no computador (Chrome ou Edge), o botão **Instalar agora** chama a instalação do navegador num toque. No iPhone e no iPad, mostra o passo a passo do aparelho (Compartilhar › Adicionar à Tela de Início).
- Quando o BM está aberto no navegador, um aviso no rodapé oferece a instalação. O ✕ esconde o aviso por 30 dias.
- QR code e link com `#instalar` para instalar em outro aparelho: o BM abre já com o passo a passo daquele aparelho.
- Dica para deixar o BM fixo num aparelho do setor (Fixar app no Android, Acesso Guiado no iPhone/iPad, quiosque no Windows).
- O app instalado acompanha a rotação da tela (antes ficava só em pé), para usar o tablet deitado.

## v3.19.0 — Ferramentas no almoxarifado
- Todo item do almoxarifado tem um **grupo**. Já vêm dois: **📦 Peças e materiais** (o padrão: item sem grupo fica aqui) e **🔧 Ferramentas**. No cadastro do item dá para tocar num deles ou digitar um grupo novo.
- Na tela do almoxarifado, os botões do alto filtram por grupo (**Todos**, **📦 Peças e materiais**, **🔧 Ferramentas**) e a lista sai separada por grupo.
- Com um grupo selecionado, **＋ Novo item** já abre nesse grupo, e item novo digitado em **🛒 Lançar compra** entra nele (o formulário avisa).
- O grupo aparece no detalhe do item e entra na busca.
- O grupo fica no próprio cadastro do item (campo `grupo`); o banco não mudou.

## v3.18.0 — Certificado do tacógrafo
- No item **Tacógrafo (aferição)** dos caminhões, o botão **🔎 Consultar no Inmetro** abre a consulta pública do certificado do cronotacógrafo (só pela placa, sem login), com placa e Renavam para copiar, e já deixa o certificado novo pronto para anexar com a validade.
- O certificado baixado desse site vem com final **.html**, mas é um PDF. Os campos de arquivo do app passam a aceitar esse arquivo: o tipo é conferido pelo conteúdo e ele fica salvo como **.pdf**. Se for mesmo uma página da internet, o app avisa.
- O nome do anexo também é corrigido ao abrir, compartilhar ou baixar: arquivo que é PDF sai com final .pdf.
- O certificado salvo pelo botão recebe o nome padrão "Tacógrafo INMETRO até DD-MM-AAAA - <equipamento> <placa>.pdf".

## v3.17.0 — Zebra no Windows
- No Windows, o botão **🖨️ Imprimir na Zebra** abre a janela de impressão do navegador já com a etiqueta, num PDF do tamanho exato dela (100 × 150 mm). Na primeira vez escolha a impressora **ZDesigner ZD220**; o Chrome lembra a escolha.
- O botão por USB não aparece mais no Windows: lá o driver da Zebra fica com a porta USB e o navegador recebia "Access denied". No Mac e no Android a impressão direta por USB continua igual.
- No driver da Zebra no Windows, o papel padrão tem de ser **100 × 150 mm, retrato** (*Preferências de impressão*).
- O ajuste fino da etiqueta de alinhamento (deslocar e girar 180°) também vale no Windows e fica guardado em cada computador.
- No Windows, o **📄 Gerar PDF** das etiquetas também sai no tamanho exato da etiqueta.

## v3.16.0 — Lançamento privado
- O administrador pode marcar uma revisão, uma compra ou uma OS como **🔒 Lançamento privado** (caixa no fim do formulário). A partir daí só ele vê o lançamento, o valor e os arquivos dele. No histórico o lançamento aparece com o selo **🔒 Privado**.
- **A regra vale no banco, não só na tela** (`supabase/lancamento-privado.sql`, já aplicado no projeto): para os outros logins o lançamento não existe. O custo dele sai dos valores que o assistente recebe e do "Total gasto" que ele vê.
- **Arquivos**: os de um lançamento privado ficam guardados no próprio lançamento (e não no cadastro do equipamento, que a equipe toda lê) e sobem para a pasta que só o administrador abre. Fotos e arquivos ligados a um lançamento privado ficam bloqueados para os outros logins em qualquer pasta.
- Marcar ou desmarcar depois leva os arquivos junto (do equipamento para o lançamento e de volta). Quem já tinha o lançamento no aparelho perde a cópia na sincronização seguinte, depois de atualizar o app.
- As **vendas**, que o app já mostrava só ao administrador, passaram a ter a mesma proteção no banco.
- Recibos e movimentos do almoxarifado não têm a opção.
- `AGENTS.md`, na raiz, reúne as regras do projeto para quem for mexer no código (pessoa ou IA).

## v3.15.2 — Envio de arquivos refeito (o "CRLV vazio" do iPhone)
- **Causa**: no iPhone, o arquivo escolhido em "Arquivos" e guardado direto no aparelho podia ficar vazio por dentro (informava o tamanho certo, mas a leitura não devolvia o conteúdo). O envio saía sem corpo, o servidor recusava ("No content provided") e a sincronização ficava com erro a cada tentativa.
- **Ao anexar**: o conteúdo é lido na hora e conferido (tamanho, e tipo pelo começo do arquivo). Com internet, o documento já sobe nesse momento; sem internet, fica guardado como dado em memória e sobe depois. Arquivo ilegível, acima de 10 MB ou que não é PDF/JPG/PNG/WebP é recusado ali mesmo, com aviso. Outras imagens (HEIC, por exemplo) viram JPG.
- **Ao sincronizar**: cada arquivo é lido inteiro e conferido antes do envio, e o que sobe são os bytes lidos. O que não tem como ser enviado sai do registro e o app avisa qual foi, para anexar de novo (o restante do lançamento sobe normalmente).
- Alteração salva enquanto uma sincronização está em andamento sobe logo em seguida (antes só no próximo gatilho).
- Enquanto um documento sobe, a janela fica travada para não salvar em dobro.

## v3.15.1 — Sincronização não trava mais por um arquivo
- Arquivo guardado no aparelho que ficou vazio/ilegível sai do registro e o app avisa para anexar de novo (antes travava toda a sincronização).
- Um registro que falha ao enviar fica na fila, mas não impede os outros nem o download das novidades.

## v3.15.0 — Cupom e comprovante juntos no PDF da compra
- O PDF da compra/revisão traz, na mesma página, as imagens dos documentos anexados a ela (cupom, nota, comprovante), lado a lado e sem cortes; PDF anexado continua só em Documentos.
- Quem não é administrador não vê os documentos financeiros no PDF.

## v3.14.0 — Assinatura por link nas vendas

- Na venda, **🔗 Gerar link para o comprador assinar**: escolhe o PDF anexado à venda (ou escreve as condições), a frase de aceite e a validade do link.
- O link (`#assinar=…`) abre uma **tela pública, sem login**: o comprador confere os itens, o valor, as condições e o PDF, informa **nome completo e CPF ou CNPJ** e **assina na tela**.
- Depois de assinado, a venda passa de proposta para **venda fechada** e mostra quem assinou, com a assinatura, a data, a hora e o IP. **📄 Comprovante de aceite (PDF)** em uma página.
- É **assinatura eletrônica simples**: não usa certificado digital (ICP-Brasil ou gov.br).
- Banco: tabela `frota_aceites` (só o administrador lê; registro assinado não se altera nem se apaga pelo app) e as funções `frota_aceite_ver` e `frota_aceite_assinar`, as únicas abertas a quem não tem login, limitadas ao envelope do próprio token.

## v3.13.0 — Vendas de produtos e máquinas

- **Novo lançamento "Venda"** no equipamento (botão **💰 Nova venda (produto ou máquina)**): o que foi vendido (produto/peça ou o próprio equipamento), itens, valor, comprador, forma de pagamento, condição/prazo e situação (proposta, venda fechada, entregue a receber, recebida ou cancelada).
- **Tela "💰 Vendas"** (aba e menu): todas as vendas de todos os equipamentos, com os totais em proposta, a receber e recebido.
- O valor da venda fica no próprio lançamento, como no recibo, e **não entra no "Total gasto"** do equipamento.
- **Documentos da venda**: novo tipo de arquivo "Venda (proposta / contrato)", guardado na pasta que só o administrador lê e vinculado à venda (botão **📁 Documentos desta venda**).
- Na venda do próprio equipamento, dá para marcar o equipamento como **Vendido** no mesmo passo.
- Só o administrador lança, altera e vê as vendas.

## v3.12.0 — Compra e revisão no padrão do recibo: valor total e assinatura

- O PDF da **compra** e da **revisão** (lançamento simples) passou a seguir o padrão do recibo: caixa **VALOR TOTAL** em destaque e, no fim, a **assinatura do administrador** (carimbo digital, ou linha em branco para assinar à mão).
- **🔐 Assinar com PIN** também no lançamento simples, só para o administrador. Vale a mesma regra do recibo: a assinatura fica em campos do registro, pode ser por PIN ou por comando, e sai com aviso se os dados forem alterados.
- **Fundo branco passa a ser o padrão** do PDF. Quem escolher "Colorido" na janela do PDF continua com colorido naquele aparelho.

## v3.11.1 — Assinatura do pagador não sai ao colher a do recebedor

- No recibo já assinado digitalmente pelo pagador, colher a assinatura de quem recebeu ou anexar comprovante não tira mais a assinatura digital. Ela só sai, com aviso, quando algum dado do recibo muda (valor, data, recebedor, pagador, referente, forma, OS, cidade ou observações).

## v3.11.0 — Recibo com a foto do equipamento e pagador padrão

- **Recibo no padrão da OS**: o PDF do recibo passou a trazer, no topo, a foto e os dados do equipamento (nome, modelo/tipo, placa e chassi ou nº de série, ano), junto com a forma de pagamento e a OS relacionada. Continua em uma página: o comprovante encolhe para caber.
- **Pagador padrão**: em recibo novo lançado pelo administrador, o campo "Pagador" já vem com o nome dele (antes vinha do último recibo ou do proprietário do equipamento). O campo continua editável.

## v3.10.0 — Assinatura digital do pagador no recibo

- No recibo apareceu o botão **🔐 Assinar com PIN (pagador)**, só para o administrador. O campo do pagador passa a mostrar o carimbo **"Assinado digitalmente"**, com nome, data, hora e código, na tela e no PDF. A assinatura de quem recebeu não muda.
- A assinatura fica em campos do recibo (`assinaturaPagTipo`, `assinaturaPagNome`, `assinaturaPagEm`, `assinaturaPagCodigo`) e o carimbo é desenhado a partir deles. Há dois tipos, e o carimbo diz qual foi: **PIN** (digitado no app) e **por comando** (o administrador mandou assinar e o registro foi gravado fora do app).
- Alterar um recibo assinado tira a assinatura digital do pagador, com aviso antes; é preciso assinar de novo.

## v3.9.2 — Compra com mão de obra

- Na compra de peça, o quadro passou a se chamar **O que foi comprado / serviços**, na tela e no PDF, para caber a mão de obra de instalação lançada junto com a peça.

## v3.9.1 — Compra de peça no equipamento e PDF do lançamento simples

- **Compra de peça**: o lançamento simples (o da "Nova revisão") ganhou o campo **Tipo de lançamento** — *Revisão / serviço* ou *Compra de peça* — e o campo **Fornecedor / loja**. A compra aparece no histórico do equipamento com a etiqueta **Compra** e o fornecedor, e entra no total gasto como os outros lançamentos.
- **PDF do lançamento simples**: botão **📄 Gerar PDF** na revisão e na compra, no mesmo padrão da OS: uma página, foto e dados do equipamento, o que foi comprado ou trocado, custo total e observações, em **fundo branco** ou **colorido**. O título sai como *Despesa de compra* ou *Registro de revisão*, com a data.
- PDF: o sinal de menos (−) e as reticências (…) sumiam do texto; agora saem como "-" e "...". Sem nome de mecânico ou de responsável, fica só a linha para assinar.

## v3.9.0 — PDF da OS em uma página, fundo branco para impressão e mecânico confirmado com PIN

- **OS em uma página**: o PDF foi reorganizado para caber em uma folha A4. Os dados do equipamento e da OS ficam juntos ao lado da foto, o checklist vai em duas colunas, os totais em uma linha, o serviço executado e as observações lado a lado, e as três assinaturas (mecânico, responsável e administrador) na mesma linha. Quando a OS é grande o texto diminui sozinho; só passa para a segunda página se nem assim couber (muitas fotos ou muitas peças).
- **Fundo branco para impressão**: na janela do PDF apareceram dois botões, **🖨️ Fundo branco (impressão)** e **🎨 Colorido**. O fundo branco sai sem faixa nem áreas pintadas, com texto preto e linhas finas. O app lembra a última escolha em cada aparelho. Vale para a OS e para o recibo.
- A observação de um item do checklist continua saindo: em OS com mais de 8 itens ela vai numa linha logo abaixo do checklist.
- Assinaturas e carimbo saem mais nítidos, sem o fundo acinzentado.
- **Mecânico confirmado com o PIN do administrador**: ao finalizar a OS com PIN, a caixa **Confirmar também o mecânico** põe no campo do mecânico o carimbo **"Confirmado pelo administrador"**, com o nome do mecânico, quem confirmou, data, hora e código. Em OS já finalizada, o botão **🔐 Confirmar mecânico com PIN** faz o mesmo. O carimbo não é a assinatura do mecânico: ele diz quem confirmou. Se o mecânico assinar à mão depois, ou se o nome dele mudar na OS, o carimbo sai.

## v3.8.5 — Gerar / atualizar CRLV

- No item **Licenciamento / CRLV** de cada veículo apareceu o botão **🔄 Gerar / atualizar CRLV**. Ele abre uma janela com a **placa** e o **Renavam** prontos para copiar e os links oficiais do **Portal de Serviços da Senatran** (gov.br): *Meus Veículos* e *Baixar CRLV*. Vale para veículo de qualquer estado; o login é o gov.br do proprietário.
- Na mesma janela dá para **atualizar o item**: escolher o PDF (ou foto) do CRLV novo, informar o vencimento do próximo licenciamento e a observação. O arquivo vira o anexo do item e, com a data preenchida, o status volta a ser automático.
- O botão aparece para o administrador e para o assistente.

## v3.8.4 — PDF direto na OS, na revisão e no recibo

- Os formulários de **Ordem de Serviço** e de **revisão rápida** ganharam o campo **Documentos (PDF ou foto)**, com o tipo do documento (nota, comprovante, recibo, orçamento, garantia). O arquivo é gravado junto do lançamento ao salvar.
- O detalhe da **revisão** e o do **recibo** ganharam o botão **📁 Documentos**, como a OS já tinha, para ver, exportar e anexar depois.
- Como no restante do app, só o administrador anexa; comprovantes e notas continuam visíveis só para ele.

## v3.8.3 — Valor não some mais com o cadeado fechado

- Com o cadeado fechado, o app aceitava o custo digitado e descartava sem avisar. Agora a **revisão rápida** não mostra o campo de custo nessa situação e, junto com a **OS**, exibe no topo o aviso "Cadeado fechado", com o botão **Abrir cadeado** (pede o PIN e volta para o formulário).
- Se mesmo assim um lançamento for salvo com valor e o cadeado fechado, aparece a janela **Valor não gravado**, com a quantia que ficou de fora e o caminho para incluir.
- Para quem não é administrador, a revisão rápida informa que o custo é lançado pelo administrador.

## v3.8.2 — Layout para computador

- Em janela larga (a partir de 1000 px), as abas viram um **menu lateral** com rolagem vertical, a tela inicial mostra mais equipamentos por linha e a página do equipamento se divide em **duas colunas** (foto, botões e dados à esquerda; documentos, arquivos e histórico à direita).
- As janelas (formulários, OS, documentos) abrem **centralizadas** e mais largas.
- Em janela estreita no computador, a rodinha do mouse rola a fila de abas.
- No celular nada muda.

## v3.8.1 — Créditos das fotos por equipamento

- **Menu › Sobre e créditos das fotos** passou a listar o crédito de toda foto ilustrativa gravada em um equipamento (autor, licença e link do original), e não só as dos equipamentos padrão.
- O equipamento padrão **JCB 426ZX** teve o nome corrigido conforme a plaqueta (antes aparecia como 426EX).

## v3.8.0 — Impressão direta na Zebra (USB)

- Botão **Imprimir na Zebra (USB)** nas etiquetas: no Chrome/Edge do computador, a etiqueta vai direto pelo cabo, sem janela de impressão nem escolha de papel. Na primeira vez o navegador pergunta qual impressora usar.
- O PDF das etiquetas passou a ter página de **4 × 6 pol**, que é o papel `4.00x6.00"` do driver da Zebra no Mac (o desenho de 100 × 150 mm fica centralizado).
- **Etiqueta de alinhamento** com réguas em milímetros e ajuste fino (deslocamento e giro de 180°) da impressão direta.
- Saiu o download de arquivo ZPL.

## v3.7.1 — Etiquetas: um tamanho só e modo de recortar

- Padrão único de rolo: **100 × 150 mm**. A opção de 50 × 25 mm saiu.
- A etiqueta de identificação também sai em **2, 4 ou 8 por etiqueta**, com linha pontilhada para recortar (peças e caixas pequenas).
- Dá para juntar várias identificações diferentes na mesma impressão.

## v3.7.0 — Central de etiquetas (Zebra)

- **Etiqueta de próxima revisão** do equipamento: serviço, data e leitura da próxima, com QR code que abre o equipamento no sistema. Pode guardar a próxima revisão no cadastro (entra nos alertas).
- **Etiqueta de identificação** com texto livre (título e até 3 linhas), sem cadastrar nada; código opcional vira QR e código de barras.
- Saída em PDF ou ZPL, no rolo de 100 × 150 mm.
- Menu ⋮ → *Etiquetas (Zebra)* e botão na tela do equipamento. Nova categoria *Trator agrícola*.

## v3.6.2 — Aviso de vencimento com 30 dias

Itens com data passam a aparecer como "Vence em breve" 30 dias antes (eram 15).

## v3.6.1 — Observação do documento visível

Nos itens de *Documentos e vencimentos* que têm data, a observação (número, limites, restrições) passa a aparecer abaixo do prazo; se for longa, em "ver detalhes".

## v3.6.0 — Ficha técnica do documento

- Cada equipamento ganha uma **ficha técnica** com o que consta no documento (cor, combustível, potência, nº do motor, eixos, pneus, capacidade, PBT, CMT, tara, uso, município, placa anterior). Aparece em *Dados do equipamento* e pode ser editada no formulário.
- Correção: logo depois de abrir o app, a tela do equipamento podia aparecer sem os botões do administrador até trocar de aba. O perfil não fica mais vazio enquanto é recarregado.

## v3.5.1 — Nome da prancha conforme o documento

O equipamento padrão passa a se chamar **Prancha Pastre** (marca que consta no documento), inclusive no crédito da foto.

## v3.4.0 — Assistente vê os valores das OS
- O assistente vê o total de cada OS, a mão de obra e o preço de cada peça, sem PIN (função `frota_financeiro_equipe()`).
- Notas fiscais e comprovantes continuam só do administrador. O assistente não grava valores: só o administrador lança ou altera custos.

## v3.3.0 — Botões de documentos anexados
- No equipamento, ao lado de "Novo recibo": **📁 Documentos anexados (garantias e comprovantes)**.
- Na OS, ao lado de "Gerar recibo desta OS": **📁 Documentos desta OS**. Mostra primeiro os vinculados à OS e depois os do veículo, e permite anexar já vinculado à OS.

## v3.2.0 — Assistente vê total acumulado, OS fechadas e documentos
- Assistente vê o **Total gasto** acumulado de cada equipamento (só a soma; preços de peças e mão de obra continuam ocultos). Vem da função `frota_totais_por_maquina()` no servidor.
- Assistente consulta OS finalizadas sem poder alterar ou excluir.
- Aba 📁 Arquivos: o assistente vê garantias, documentos e "outros" (pasta `doc/arq/`). Comprovantes, notas, recibos e orçamentos continuam só do administrador (`nf/arq/`).
- Nova categoria de arquivo: **Garantia / certificado**.

## v3.1.0 — Assinatura por PIN
- Finalizar OS: **🔐 Assinar com PIN** (o PIN é conferido no servidor). Gera o carimbo "ASSINADO DIGITALMENTE — Bruno Menegalli", com data, hora e código de verificação, que sai na tela e no PDF.
- A assinatura à mão continua disponível.

## v3.0.0 — Aba "Arquivos e comprovantes" por equipamento
- No equipamento (só administrador): **📁 Arquivos e comprovantes** reúne comprovantes de pagamento, notas/cupons, recibos, orçamentos, os anexos dos documentos (CRLV…) e as notas fiscais das OS.
- **＋ adicionar**: PDF ou foto (vários de uma vez), com tipo, descrição, data e vínculo opcional a uma OS/recibo.
- Cada arquivo: **Abrir / imprimir**, **Compartilhar / exportar**, **Baixar**, **Remover**.
- Guardados em `nf/arq/<equipamento>/` — o armazenamento só deixa o administrador ler.

## v2.9.0 — Anexos nos documentos
- Cada item de documento (CRLV, seguro, tacógrafo…) aceita **PDF ou foto** (até 10 MB): ✎ › 📎 Anexar.
- No equipamento, o item mostra 📎 com **Abrir / Compartilhar-exportar / Baixar**.
- Anexos vão para o armazenamento privado (`doc/<equipamento>/…`) e entram no backup exportado.

## v2.8.0 — Acesso por link ou QR code
- Gerenciar acessos › **📲 Link / QR de acesso**: gera um link pessoal (vale 3 dias, uso único) e mostra o QR code na tela.
- A pessoa aponta a câmera (ou toca no link do WhatsApp), toca em **Entrar** e já cria a própria senha — sem digitar e-mail nem senha provisória.
- Gerar um link novo cancela o anterior. Tabela `frota_convites` (só o servidor acessa; guarda apenas o hash do link).

## v2.7.0 — Acessos pelo celular com senha provisória
- Menu › 👥 Gerenciar acessos: **Adicionar pessoa** gera uma senha provisória (sem depender de e-mail) e oferece **Enviar pelo WhatsApp** / **Copiar**.
- E-mail opcional: sem e-mail, o login vira um apelido do e-mail do administrador (ex.: `bruno+nome@...`).
- Cada membro/assistente tem **🔑 Nova senha provisória** (a antiga deixa de valer). Senha de administrador não se troca por aqui.
- No primeiro acesso com senha provisória o app obriga a pessoa a criar a própria senha.
- Bloquear / Desbloquear continuam iguais.
