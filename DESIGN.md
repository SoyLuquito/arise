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

Colchetes só aparecem em tag de Rank, sempre na cor oficial do Rank:
[E] branco, [D] amarelo claro, [C] laranja claro, [B] bronze,
[A] prateado, [S] dourado, [N] turquesa brilhante, [M] roxo brilhante.
Não existe Rank F: o equipamento inicial é [E]. A tabela vive em
`RANKS`/`rankColor` no `game-data.js` e vale para caçador, itens e portais.

## Inventário (28/12/2026)

Tela própria aberta pela navegação (desktop e mobile). À esquerda o
boneco (silhueta neutra) com slots nos lugares do corpo: cabeça,
peitoral, braço E, braço D, calça, pés, Arma 1, Arma 2 e 3 acessórios.
À direita o grid de itens com filtros: Todos, Armas, Armaduras,
Consumíveis, Eventos e Missões. Tocar num item mostra detalhes e o botão
Equipar/Desequipar; um item por slot, equipar troca o anterior e salva
no Firestore (ou local, no modo de teste). A ficha mostra só HP e MP.
