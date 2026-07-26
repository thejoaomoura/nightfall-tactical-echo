# NIGHTFALL — Tactical Echo

Clone de *Bullet Echo* em **um único arquivo HTML** (`index.html`, ~170 KB).
Three.js r128 via CDN; todo o resto — arte, som, mapas — é embutido ou gerado em runtime.

## Rodar

Abra `index.html` no navegador. Precisa de internet só para o `<script>` do Three.js.

## Rebuild

Os fontes vivem em `src/`. Para regerar o arquivo único:

```bash
node build.js
```

- `src/index.template.html` — HTML, CSS e markup do HUD
- `src/g1-core.js` — config de heróis/armas, geração de mapa, raycast DDA, áudio, input
- `src/g2-sim.js` — renderer, fog of war, entidades, combate, IA dos bots
- `src/g3-render.js` — animação 2.5D, FX, HUD, minimapa, loop, menus

Para regerar o bundle de assets a partir de `assets/raw/` (precisa de `ffmpeg` no PATH),
veja o pipeline descrito em *Assets* abaixo; o resultado é `assets/assets.json`.

## Assets

Todos de [freegameassets.com](https://www.freegameassets.com/library), **licença CC0**
(uso livre, inclusive comercial, sem atribuição obrigatória). Foram baixados via Firecrawl,
redimensionados com ffmpeg (ícones 112px, brasões 80px, texturas 256px), convertidos para
WebP e embutidos como data-URI — 51 KB de imagem crua, 22 arquivos, zero requisições de rede.

| Uso no jogo | Pack |
|---|---|
| Armas, habilidades, itens (14 ícones) | Modern Military Icons |
| Chão, paredes, engradados (3 texturas seamless) | Dystopian Cyberpunk Textures |
| Brasões de esquadrão (5) | Faction Crests |

Áudio é **sintetizado em runtime** com a Web Audio API — nenhum arquivo de som baixado.

## Mecânicas implementadas

- **Fog of war por máscara**: leque de visibilidade traçado com raycast DDA numa grade de
  tiles, renderizado numa RenderTarget 512², aplicado por um quad de tela cheia que
  reconstrói a posição no chão. Paredes recortam o cone de verdade.
- **Sem botão de tiro** — a arma dispara sozinha ao ter alvo válido no cone e no alcance.
- **Ruído como informação tática**: agachar / andar / correr / atirar produzem raios
  audíveis distintos. Som inimigo atravessa paredes com abafamento (lowpass) e aparece
  como *direção* no HUD, nunca como posição exata. O medidor "RUÍDO" mostra seu raio real.
- **Visibilidade autoritativa**: quem não está no cone nem na visão periférica recebe
  `visible = false` — não é desenhado nem aparece no minimapa.
- **5 operadores** com arma, habilidade, cone, alcance e assinatura sonora próprios.
- **4 modos**: Solo (15), Esquadrão 3v3, Duplas, Zona Crítica (com zona que encolhe).
  TDM e Duplas têm respawn por tickets.
- **IA**: patrulha → investiga ruído → caça → engaja → recua para curar, navegando por
  campo de distâncias BFS, com atraso de reação humano ao avistar.
- **Animação 2.5D procedural**: balanço de caminhada, inclinação na direção do movimento,
  respiração, recuo elástico da arma, flash de dano, queda na morte, sombra de contato.

## Performance

17 draw calls e ~5.000 triângulos por frame com 15 entidades em cena — tudo via
`InstancedMesh` reconstruído por frame (1 draw call por tipo de peça, não por personagem).
Sem shadow maps. DPR limitado a 1.0–2.0 e contagem de raios do cone reduzida conforme o
hardware. Medido sem quedas de frame ao longo de 180 frames consecutivos.

## Notas

- `?debug` na URL expõe `window.NF` com estado, pools e funções para inspeção.
- Não testei o caminho `file://` (o harness de teste bloqueia esse protocolo). Como não há
  `fetch`/XHR e toda a arte é data-URI, deve funcionar por duplo-clique.
- É protótipo single-player contra bots. Multiplayer real exigiria servidor autoritativo —
  a separação entre estado do jogo e estado visível já está preparada para isso.
