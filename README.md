# Toca Disco

![Licença MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-green) ![Electron](https://img.shields.io/badge/Electron-45-47848F) ![Plataformas](https://img.shields.io/badge/macOS%20%7C%20Windows%20%7C%20Linux-lightgrey)

![Toca Disco](docs/preview.png)

**Toca Disco** transforma o que está tocando no seu Spotify em uma experiência analógica. De um lado, um toca-discos realista gira o vinil com a agulha pousada no sulco. Do outro, a capa do álbum ganha destaque, com um player elegante mostrando música, artista e progresso.

O grande charme é o filtro **Textura Vinil**: com um toque, ele adiciona em tempo real o chiado suave e os estalos característicos de um disco de verdade. Dois botões giratórios, **Chiado** e **Estalos**, deixam você ajustar o clima, do vinil novinho ao LP garimpado no sebo.

Feito com Electron e a Web API do Spotify. Você entra com a sua conta no próprio site do Spotify, e nenhuma senha passa pelo app.

## Recursos


- O disco gira a 33⅓ rpm quando a música toca, e acelera ou freia aos poucos, como um prato de verdade.
- A capa do álbum vira o selo do disco.
- O braço anda da borda até o centro conforme a faixa avança. Quando você pausa, ele "levanta" (a sombra se afasta).
- Player com título, artista, álbum e ano, barra de progresso clicável, anterior, play/pause, próxima, aleatório, repetir e volume.
- Controlador **Textura vinil** (canto inferior do toca-discos): liga/desliga e dois botões giratórios, CHIADO (ruído de superfície e rumble) e ESTALOS (poeira e risquinhos). Arraste para cima/baixo ou use a roda do mouse; duplo clique volta ao padrão. A textura é gerada pelo app e toca junto com a música, só enquanto ela estiver tocando.
- Atalhos: espaço (play/pause), ← (anterior), → (próxima).

## Como usar

1. Instale o [Node.js](https://nodejs.org) (versão 20 ou mais nova).
2. Crie um app no [painel de desenvolvedor do Spotify](https://developer.spotify.com/dashboard):
   - **Redirect URI**: `http://127.0.0.1:8888/callback`
   - Marque **Web API** e salve. Copie o **Client ID**.
3. Baixe o código e instale:
   ```bash
   git clone https://github.com/sandrincosta/emulador.de.toca.discos.git
   cd emulador.de.toca.discos
   npm install
   npm start
   ```
4. Cole o Client ID na tela inicial e clique em **Conectar ao Spotify**. O navegador abre para você autorizar, e pronto. O login fica salvo.

> Dica: para não precisar colar o Client ID, defina a variável de ambiente `TOCA_DISCO_CLIENT_ID` antes de rodar `npm start`.

### Gerar um instalador

```bash
npm run dist:mac    # .dmg
npm run dist:win    # instalador .exe
npm run dist:linux  # AppImage
```

O instalador fica na pasta `dist/`.

## Bom saber

- O som continua saindo do Spotify, onde quer que ele esteja tocando. O Toca Disco espelha e controla essa reprodução, ele não toca o áudio sozinho.
- Desde fevereiro de 2026, quem cria o app no painel do Spotify precisa ter **Spotify Premium**. Os botões de controle (pausar, pular, volume) também exigem Premium.
- Alguns aparelhos (como certos celulares) não aceitam mudança de volume pela API.

## Estrutura

```
main.js                    processo principal: janela, login OAuth PKCE e Web API do Spotify
preload.js                 ponte segura entre a janela e o processo principal
src/index.html             interface
src/styles.css             visual do toca-discos e do player
src/renderer.js            lógica da interface e sincronização com o Spotify
src/vinyl-fx.js            textura de vinil (chiado e estalos)
src/vinyl-noise-worklet.js gerador de ruído em AudioWorklet
```

## Privacidade

O login usa OAuth com PKCE, sem nenhum segredo no código. Os tokens ficam só no seu computador, na pasta de dados do app (`spotify.json`). Nada é enviado para outro servidor além do próprio Spotify.

## Licença

[MIT](LICENSE)
