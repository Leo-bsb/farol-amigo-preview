# Marca e copy — Farol Amigo

## Nome

**Farol Amigo.** O farol não move o barco: ele mostra para onde ir e avisa da pedra.
Amigo porque quem chama atenção antes do naufrágio é quem se importa.

Assinatura curta: **Farol Amigo — quem ligar hoje.**

## Foco atual de nicho

O nicho de entrada é **academia**. A copy da landing e os templates de abordagem falam
primeiro com dono/gestor de academia. Escola de idiomas é o segundo pack, com vocabulário
e benchmark próprios, usando o mesmo motor. Não criar marca/produto separado antes de
validar o pack de academia com pilotos pagos.

## Identidade visual (v2) — "farol de bairro"

O Farol Amigo não é uma torre de vigilância corporativa. É o farol do bairro:
pintado à mão, luz amarela, cheiro de maresia, alguém acenando do alto para avisar
que tem pedra à frente. A marca precisa parecer **feita por gente**, não gerada
por template de SaaS.

**Conceito:** tinta escura (breu), papel quente (cal), luz âmbar (sinal) e verde
de maré. Editorial, denso, humano. Nada de gradiente roxo, vidro fosco, ícone 3D
ou ilustração genérica.

### Símbolo

Torre trapezoidal + lanterna + dois feixes. Geometria simples, legível a 20px.
O feixe é sempre âmbar e sempre à direita (a luz aponta para onde olhar).
Arquivo: `web/public/logo-farol.svg` e componente `web/src/components/Brand.tsx`.

### Paleta

| Papel | Token | Hex |
|---|---|---|
| Papel / fundo | `ink-50` | `#F7F3EA` |
| Papel secundário | `ink-100` | `#E6E1D5` |
| Tinta principal | `ink-900` | `#101B1D` |
| Tinta média | `ink-500` | `#4C6669` |
| Maré (ação) | `brand-600` | `#1F6256` |
| Maré escura | `brand-800` | `#133E37` |
| Luz / feixe | `beam-500` | `#E5A63C` |
| Risco alto | `danger-500` | `#B23A2E` |
| Risco médio | `warn-500` | `#B7791F` |
| Saudável | `ok-500` | `#2E6B4F` |

Regra: âmbar (`beam`) é **luz**, não status. Ele aparece em feixes, sublinhados,
números-herói e no "em jogo". Status de risco usa vermelho/ocre/verde.

### Tipografia

| Uso | Fonte | Peso |
|---|---|---|
| Display, títulos, números-herói | **Fraunces** | 500–600, `opsz` alto |
| Interface, corpo, tabelas | **Manrope** | 400–700 |
| Código, coordenadas | JetBrains Mono | 400 |

Fraunces dá o caráter editorial (serifa com personalidade, não "clássica de banco").
Manrope mantém a interface limpa e um pouco geométrica.

### Textura e detalhe

- Fundo de papel com linhas hairline (`ink-100`), nunca sombra pesada.
- Coordenadas e números de seção em mono, como carta náutica (`25°25'S · 49°16'W`).
- Réguas de 1px separando blocos; espaço em branco generoso na landing.
- Cards com raio 12px, borda 1px, sombra quase invisível.
- Selo "dados fictícios" em mono, discreto.

### O que nunca usar

- Gradiente colorido em botão ou card.
- Roxo, azul-elétrico, "glassmorphism".
- Foto de banco de imagens sorrindo para a câmera.
- Ícone de foguete, gráfico de pizza 3D, emoji em título.
- Logo dentro de um quadrado com gradiente.

## Tom de voz

- Direto, adulto, sem hype. Zero "revolucionário", "disruptivo", "IA de ponta".
- Fala a língua do dono: aluno, mensalidade, turma, catraca, evasão, matrícula.
- Sempre número com consequência: "R$ 4.310 em jogo", não "9 alunos em risco".
- Frase curta. Ponto. Nada de travessão decorativo em série.
- Nunca promete o que o software não faz. Nunca inventa case real.

## Landing — copy aprovada

### Hero

**Sobrenome:** "Toda segunda, 7h, os 5 alunos que você precisa ligar."

**Subhead:**
O Farol Amigo lê a frequência e os pagamentos que sua academia já registra e transforma
isso em uma lista curta: quem está prestes a cancelar, quanto está em jogo e o que dizer
na ligação.

**Apoio:** Sem trocar de sistema. Sem treinar equipe. Sem mandar mensagem para ninguém.

**CTAs:** `Ver demonstração` (primário) · `Como funciona` (secundário)

**Prova lateral (cartão do e-mail):** trecho real do produto com 3 nomes, valor em jogo
e o roteiro expandido do primeiro.

### Problema — "O aluno raramente cancela. Ele só para de vir."

Três colunas:

1. **Ele continua pagando.** Dois, três meses no cartão, até a fatura falhar. A vaga
   fica vazia e o caixa parece saudável.
2. **O sistema mostra 42 relatórios.** Nenhum deles diz: ligue para a Marina hoje.
   Relatório é passado; ligação é decisão.
3. **Quando o dono descobre, já perdeu.** O aluno já contou para três amigos que
   "largou a academia", e a reposição custa 5× mais que a retenção.

### Como funciona

1. **Importação em 48 horas.** CSV do seu sistema. Alunos, frequência de 90 dias,
   pagamentos. Nenhuma integração, nenhuma senha, nenhuma migração.
2. **Seis sinais, um motivo.** Dias sem aparecer, queda de frequência, atraso,
   tempo de casa, troca de horário, avaliação vencida. Você vê por que cada nome está lá.
3. **A rotina.** Segunda 7h o e-mail chega. Alguém liga para cinco pessoas. Registra
   o que aconteceu em um clique. Quinze minutos por semana.

### O que o Farol Amigo não é

- **Não é ERP.** Não substitui, não compete, não migra nada.
- **Não é dashboard.** Você não vai explorar gráficos. Vai executar uma lista.
- **Não manda mensagem para o aluno.** Quem fala é você, do seu jeito.

### Preço

| | |
|---|---|
| Essencial — 1 unidade | R$ 297/mês |
| Rede — 3+ unidades | R$ 247/unidade/mês |
| Implantação | R$ 490 (grátis no anual) |
| Diagnóstico avulso | R$ 1.200 |

> Um ou dois alunos recuperados por mês pagam o plano, dependendo do ticket.

**Garantia:** 30 dias. Se o Farol Amigo não identificar alunos em risco cuja mensalidade
somada supere o valor da assinatura, você não paga.

### FAQ

1. **"Meu sistema já mostra quem não vem há 15 dias."** Mostra 40 nomes sem ordem.
   O Farol mostra 5 na ordem certa, com o que falar.
2. **"Preciso trocar de sistema?"** Não. Funciona ao lado do que você já usa.
3. **"Meus dados ficam seguros?"** Isolamento por academia, criptografia em trânsito,
   contrato de tratamento. Você é o controlador; o Farol é o operador.
4. **"Minha equipe vai usar?"** Recebe o e-mail, faz a ligação, marca o resultado.
5. **"Preciso de catraca?"** Não. Catraca, lista de papel ou chamada no app servem.

### CTA final

**"Quem você deveria ter ligado na semana passada?"**
O Farol Amigo responde toda segunda, às 7h.
`Ver demonstração`

## Bloco de resultados (usar apenas com dados reais dos pilotos)

Enquanto não houver 3 pilotos concluídos, o bloco deve aparecer assim:

> **Em operação nos primeiros pilotos**
> A lista priorizada apontou, em média, de 3 a 5 alunos por semana que o dono não sabia
> que estavam saindo. Números definitivos serão publicados ao fim do primeiro ciclo de 90 dias.

Proibido: "reduzimos a evasão em 32%", "mais de 200 academias", logo de cliente,
depoimento com nome e foto. Isso é mentira até existir.

## Vocabulário por segmento

| Genérico | Academia | Escola |
|---|---|---|
| aluno | aluno | aluno |
| turma | turma / modalidade | turma / nível |
| plano | plano | matrícula |
| frequência | check-in | presença |
| avaliação | reavaliação física | teste de nível |
| ciclo | trimestre de plano | módulo |
