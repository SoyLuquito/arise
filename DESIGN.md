# Arise HTML — identidade visual

Definida em 27/12/2026 a partir das referências do Luca:

1. **Arize (app roxo gamificado)** — preto + roxo neon, cards de quest/stats,
   check-in diário, navegação inferior no mobile, personagem em silhueta
   com aura roxa.
2. **Cards de perfil coloridos** — personagem grande em destaque com um
   círculo atrás, nível + nome + classe em tipografia forte, time/guilda
   logo abaixo. No Arise, o círculo vira o portal e a cor chapada vira
   a cor de destaque de cada classe sobre o fundo escuro.
3. **Awaken (System de Solo Leveling)** — janelas translúcidas com borda
   luminosa fina, rótulos entre colchetes `[ DAILY QUEST ]`, progresso
   `[50 / 100]`, modal de "Quest Info" e avisos do Sistema.

## Regras

- Fundo preto arroxeado (`#07050e`), painéis de vidro escuro com blur.
- Roxo System como cor principal; cada classe tem sua cor de destaque.
- Rajdhani para títulos/números, DM Sans para texto.
- Botões principais em pílula com gradiente roxo e brilho.
- Barras: XP roxa, HP verde, mana azul, energia amarela.
- Desktop com navegação no topo; mobile com navegação inferior fixa.
- Arte principal: `assets/hunter-shadow.webp` — silhueta preta do caçador
  de duas adagas, só os olhos brilhando em violeta, usada no login, na
  criação e na ficha. Personagem sempre na parte alta da composição,
  sem texto por cima dele.
- Minimalismo (ajuste de 27/12/2026): poucos textos, nada de frases
  soltas ou chips decorativos; a janela do Sistema e as cores carregam
  a identidade. Funcionalidade não se perde para enfeite.

## Estrutura atual

- `index.html/css/js` — acesso (login/cadastro com Firebase Auth).
- `menu.html/css/js` — criação do caçador no primeiro acesso e tela
  principal (ficha, missão diária, atributos, equipamento, portais).
- `firebase.js` — configuração compartilhada do Firebase (Auth + Firestore).
- `game-data.js` — classes, atributos e caçador inicial.
- `theme.css` — variáveis e componentes visuais compartilhados.
- `firestore.rules` — regras de segurança para publicar no console.

## Combate

- Lutas 100% por turnos. PvE: jogador contra uma horda de 1 a 6 criaturas.
- Armas têm skills próprias, com ataques diferentes por arma; habilidades de classe entram por cima disso.
- Classes: Tanque, Lutador, Assassino, Mago, Atirador e Suporte, cada uma com equipamento inicial próprio Rank F.

## Ranks e colchetes (28/12/2026)

Sem colchetes em lugar nenhum, nem no Rank: a tag é só a letra, sempre
na cor oficial do Rank: E branco, D amarelo claro, C laranja claro,
B bronze, A prateado, S dourado, N turquesa brilhante, M roxo brilhante.
Não existe Rank F: o equipamento inicial é E. A tabela vive em
`RANKS`/`rankColor` no `game-data.js` e vale para caçador, itens e portais.

## Inventário (28/12/2026)

Tela própria aberta pela navegação (desktop e mobile). À esquerda o
boneco (silhueta neutra) com slots nos lugares do corpo: cabeça,
peitoral, braço E, braço D, calça, pés, Arma 1, Arma 2 e 3 acessórios.
À direita o grid de itens com filtros: Todos, Armas, Armaduras,
Consumíveis, Eventos e Missões. Tocar num item mostra detalhes e o botão
Equipar/Desequipar; um item por slot, equipar troca o anterior e salva
no Firestore (ou local, no modo de teste). A ficha mostra só HP e MP.

## Armas iniciais e card do item (28/12/2026)

Espada de Ferro E: Corte 5–9, fileira da frente. Faca de Ferro E:
Apunhalar 3–6, 10% de Sangramento (dano mínimo da arma por 2 turnos do
alvo). Cajado de Madeira E: Dardo de Mana 5–11 por 2 MP em qualquer
fileira + Cajadada 1–3. Arco de Madeira E: Tiro Único 3–11 em qualquer
fileira. Porrete de Ferro E: Impacto Restaurador 3–7, recupera 1 MP ao
acertar. Skills de arma não gastam MP salvo custo declarado e têm
cooldown próprio; armas têm categoria (Espada, Lança, Machado...) e
maestria que sobe com o uso e libera novas skills. Imagens dos itens são
pixel art enviada pelo Luca (assets/items/), embutidas no repositório.

Card do item: desktop mostra ao passar o mouse e fixa ao clicar; mobile
abre ao tocar como janela flutuante fechável. Detalhes na cor do Rank,
com equipar/desequipar e descartar com confirmação (exceto itens de
missão/evento). Inventário no desktop cabe na tela, só o grid rola.

## Atributos — conceitos (Luca, 28/12/2026)

- **Força**: aumenta o dano físico das armas corpo a corpo. Bônus de dano físico exibido no resumo.
- **Vitalidade**: aumenta HP máximo (+10 por ponto acima de 1, base 100) e regeneração passiva de HP: 5 HP a cada 3 minutos, +1 HP curado por ponto acima de 1.
- **Intelecto**: aumenta MP máximo (+10 por ponto acima de 1, base 100), regeneração passiva de MP (mesma conta do HP) e dano mágico.
- **Agilidade**: define iniciativa nos turnos (depende do inimigo, não exibida) e esquiva: 3% base + 0,1% por ponto.
- **Percepção**: aumenta dano de armas de longa distância e crítico: 5% base + 0,1% por ponto.
- Resumo do atributo no início: descrição em tamanho normal, linhas de bônus menores, como detalhe.
- **Progressão**: ao subir de nível, +1 em todos os atributos e +3 pontos para distribuir (`gainXp` em `game-data.js`; XP do próximo nível = 100 + (nível-1)×50). Falta a tela de distribuir os pontos e a fonte de XP (portais).

## Bônus de dano e DPS (Luca, 28/12/2026)

- Bônus de dano é percentual, não fixo: **+0,2% por ponto** do atributo do tipo de dano — físico corpo-a-corpo (Força), mágico (Intelecto), físico à distância (Percepção).
- Não altera a margem da arma. Em combate: sorteia o dano na margem da skill (ex.: 5–9), aplica o bônus % sobre o sorteado e **arredonda para baixo** (`rollSkillDamage` em `game-data.js`).
- No card da arma, a skill mostra **DPS** = média da margem com o bônus, arredondado para baixo (ex.: Corte 5–9 com +0,2% de Força = 7,014 de média → DPS 7). Clicar/passar o mouse/segurar no DPS mostra a conta.
- Esquiva e crítico no resumo: parênteses só com base + bônus; o "+0,1% por ponto" vai separado, fora dos parênteses.

## Curva de XP (aprovada por Luca em 28/12/2026)

- XP para o próximo nível = **100 + 50x + 2x² + 0,04x³**, onde x = nível atual − 1, arredondado para a dezena mais próxima. Começo rápido, endgame bem mais lento.
- Conferência: nível 1 → 100 XP; 10 → 740; 30 → 4.210; 50 → 12.060; 100 → 63.460; 150 → 184.270.
- **Presa de Aço** (lobo inicial, Rank E nível 2): dá **18 de XP** — 6 lobos para o nível 2.

## Missão tutorial — o metrô (Luca, 28/12/2026)

- Ao criar o caçador, o jogador **não** vai direto ao painel: cai na primeira missão, o metrô abandonado, com janela de explicação (despertar chegando, arma da classe na mão, quebra de dungeon) e o ataque do Presa de Aço.
- Cenário: arte da estação enviada por Luca (`assets/metro.svg`). Lobo: pixel art enviada por ele (`assets/presa-de-aco.svg`). Jogador: silhueta neutra temporária.
- Grid 2×3 por lado (fileira da frente e de trás, 3 posições em cada), bem discreto no chão; jogador na frente no meio, lobo na frente no meio do lado dele.
- HUD desktop primeiro: iniciativa no topo (AGI), rodada, HP do lobo sobre ele, HP/MP do jogador e skills da arma equipada embaixo, registro da luta e dicas de tutorial indicando onde apertar.
- Presa de Aço: HP 25, AGI 6 (age antes da maioria), Arranhão 2–5 com 20% de Sangramento (2 no próximo turno, sem acumular), Mordida 4–8 com cooldown de 2 rodadas e +2 contra alvo sangrando; padrão Mordida → Arranhão → Arranhão. Passiva +5% de esquiva; Frenesi abaixo de 8 de HP (+1 no Arranhão). Atributos e Defesa não aparecem para o jogador.
- Vitória: XP 18 + Ouro 15, salva na ficha, e botão para descer ao próximo andar (a montar). Derrota: tentar de novo ou voltar ao painel.
- A aba Portais reabre a missão para teste/repetição enquanto o próximo andar não existe.

## XP de criatura (28/12/2026)
- Base comum: `10 + 4×nível + 0,1×nível²` arredondado (Presa de Aço nível 2 = 18 fora da missão).
- Tipo: comum ×1, Elite ×3, Chefe ×10.
- Diferença de nível: +2% por nível acima do jogador, −2% por nível abaixo, limitado a ±20%; XP final arredondado, mínimo 1.
- Missão tutorial tem recompensa fixa sem modificadores: 34 + 33 + 33 = 100 XP, nível 2 ao matar o terceiro Presa.
- Funções: `creatureBaseXp` e `creatureXp` em `game-data.js`.

## Despertar e naturezas (28/12/2026)
- Após os dois Presas, tela do despertar e sorteio de 3 naturezas distintas entre 8 (mesma chance); jogador escolhe 1, salvo em `nature` na ficha.
- Em Arma, botão da natureza ao lado do golpe: ataque normal + bônus mágico 2–6, custa 10 MP acertando ou não.
- Efeitos fixos: Fogo 20% Queimando (= Sangramento); Gelo 25% Resfriado 2 rodadas (AGI metade), reaplicar = Congelado pula 1; Raio 10% Paralisado pula 1 e cadeia 20%/15%/10% até 3 saltos; Terra 15% Atordoado pula 1; Vento 15% Impulso 1–3 mágico +10% esquiva até próxima rodada; Luz 20% Benção cura metade do bônus e remove 1 efeito negativo; Sombras 20% Dreno cura o bônus; Reforço 20% Postura escudo igual ao bônus até próxima rodada.
- Terceira batalha: Presa de Aço Elite nível 5 no B1, sprite 1 maior, mais forte; XP pela regra geral de Elite (base ×3 com diferença de nível).
- Subir de nível restaura todo HP e MP na hora.


## Combate mobile — valores aprovados (29/12/2026)
- Câmera: grids deslizam -34vw ao focar inimigos (perfeito, não mexer).
- Fundo: largura 230%, desliza -15% ao focar inimigos, sem zoom. Vale para todas as telas de batalha.

## Defesa e mitigação

Defesa não subtrai dano fixo. Ela vira percentual de redução com retorno
decrescente: **redução = defesa ÷ (defesa + 30)**, dano final arredondado
para baixo, mínimo 1. Broquel de Madeira (defesa 3) ≈ 9% de redução.
Teto de mitigação (ex.: 40%) ainda a definir.
