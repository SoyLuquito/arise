# Arise

RPG idle/estratégia de caçadores inspirado em Solo Leveling — versão HTML
do Arise, no estilo Gladiatus/Lioden: você gerencia seu caçador, envia ele
para portais, treina atributos, equipa itens de Rank e forma guilda.

## Como rodar

Abra a pasta no VSCode e inicie o Live Server a partir do `index.html`
(ou sirva a pasta com qualquer servidor estático). O login usa Firebase
Auth e a ficha do caçador fica no Firestore.

## Estrutura

- `index.html/css/js` — acesso (login/cadastro).
- `menu.html/css/js` — criação do caçador e tela principal.
- `firebase.js` — configuração compartilhada do Firebase.
- `game-data.js` — aptidões, atributos e caçador inicial.
- `theme.css` — identidade visual compartilhada.
- `firestore.rules` — regras de segurança para publicar no console.
- `DESIGN.md` — identidade visual do jogo.
- `assets/` — artes do jogo.
