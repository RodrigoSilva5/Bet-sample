# Relatório Técnico e Analítico: Jogo *Aero* (Turbo Games)

---

## 1. Visão Geral e Identificação
* **Nome do Jogo:** Aero
* **Desenvolvedora / Provedora:** Turbo Games
* **Gênero:** *Crash Game* (Jogo de multiplicador instantâneo)
* **Plataforma Observada:** Navegador Mobile (Web HTML5 responsivo) via `turbogames.io`
* **Modo de Execução:** Modo Demonstração (*Demo Mode*), identificado pela etiqueta lateral direita e pelo saldo fictício inicial de `$ 1.000,00`.

---

## 2. Design Visual, Direção de Arte e Áudio

### 2.1. Temática e Cenário
O jogo apresenta uma direção de arte em estilo **ilustração vetorial 2D com camadas de paralaxe**, ambientada em um cenário noturno de inverno com temática natalina/festiva:
* **Elemento Central:** Um avião biplano clássico de cor vermelha vibrante com detalhes pontilhados brancos (remetendo a um visual festivo) e uma hélice frontal animada. Nas imagens estáticas (`1000380260.png` e `1000380261.png`), nota-se inclusive um piloto usando um gorro de Papai Noel.
* **Plano de Fundo (Background):** Céu azul-escuro estrelado com flocos de neve caindo suavemente e uma grande lua cheia centralizada que ilumina a cena.
* **Camadas de Profundidade:** Montanhas nevadas ao fundo com efeito de névoa, silhuetas de pinheiros em tons escuros na base e uma pista de decolagem coberta de neve com cercas de madeira e luzes decorativas amarelas brilhantes.

### 2.2. Animações e Feedback Visual
* **Fase de Preparação (Contagem Regressiva):** O avião permanece estacionado na pista com a hélice girando lentamente. No centro da tela, surge um círculo com o ícone de uma hélice e uma barra de progresso circular verde que se preenche no sentido horário, indicando o tempo restante para registrar apostas antes da decolagem.
* **Fase de Voo (Multiplicador Ativo):** O avião acelera pela pista, decola em ângulo ascendente e estabiliza em voo no quadrante superior direito. O cenário rola continuamente para a esquerda (efeito *parallax scrolling*), dando sensação de velocidade e altitude.
* **Fase de Encerramento (*Crash*):** Quando a rodada termina, o avião acelera bruscamente para fora da tela pela direita, o multiplicador congela e muda de cor (de branco com contorno preto para **vermelho**), acompanhado da mensagem `"Round is over"` acima do número.

### 2.3. Design Sonoro (Áudio)
* **Efeitos de Contagem Regressiva:** Bipes agudos e cadenciados nos segundos finais antes da decolagem, alertando o jogador sobre o fechamento das apostas.
* **Motor do Avião:** Som contínuo de motor a hélice durante todo o trajeto de voo.
* **Interações de UI:** Cliques secos ao ajustar valores, som de confirmação ao aceitar apostas e um efeito sonoro de caixa registradora/moedas ao realizar o saque (*Cash Out*).
* **Fim da Rodada:** Efeito sonoro grave e descendente indicando a perda/encerramento do voo.

---

## 3. Interface de Usuário (UI) e Experiência (UX)

A interface é dividida em três zonas principais, otimizadas para uso vertical em smartphones:

### 3.1. Barra Superior (Cabeçalho)
* **Botão de Expansão/Menu (Topo Central):** Ícone circular com seta laranja (`>`), utilizado para abrir menus adicionais ou navegação rápida.
* **Exibição de Saldo:** Localizado no canto superior direito (ex: `$ 988.13`), atualizado em tempo real a cada aposta realizada ou ganho obtido.
* **Botão Fechar / Menu:** Ícone `X` sobreposto a linhas de menu no canto superior direito.
* **Histórico de Resultados (Barra de Multiplicadores):** Logo abaixo do topo, exibe os últimos resultados da sessão em pílulas coloridas, além do status atual (`In Play` em cinza quando há uma rodada em andamento). A codificação de cores facilita a leitura rápida da volatilidade recente:
  * **Azul:** Multiplicadores baixos (ex: `1.05`, `1.20`, `1.26`, `1.47`, `1.57`).
  * **Verde:** Multiplicadores médios (ex: `2.29`, `2.57`, `3.00`, `3.70`, `4.55`, `7.36`).
  * **Amarelo/Dourado:** Multiplicadores altos (ex: `15.20`).
* **Ícone de Histórico Completo:** Ícone de relógio pontilhado à direita das pílulas, permitindo consultar rodadas anteriores detalhadas.

### 3.2. Área Central (Palco do Jogo)
* **Multiplicador Gigante:** Número centralizado em fonte branca com contorno preto espesso, começando em $1.00\text{x}$ e crescendo exponencialmente.
* **Notificações Flutuantes (*Toasts*):**
  * *Confirmação de Aposta:* Pílula translúcida no topo da área de voo informando `"$6 bet accepted"`.
  * *Notificação de Vitória:* Banner verde vibrante no topo exibindo `"You win! $3.54"` à esquerda e `"Multiplier x1.18"` à direita.
* **Indicador Social (Jogadores Online):** No canto inferior direito da área visual (ex: `34/226` ou `23/215`), mostra quantos jogadores ainda estão ativos na rodada em relação ao total de apostadores conectados. A seta para cima (`^`) permite expandir a lista de apostas ao vivo.

### 3.3. Painel de Controle Inferior (Área de Apostas)
O jogo conta com **dois painéis de aposta idênticos e independentes** empilhados verticalmente, permitindo estratégias simultâneas:
* **Seletor de Valor:** Botões `-` e `+` ladeando o valor numérico (ex: `$ 6`), permitindo ajuste fino.
* **Atalhos Rápidos de Valor:** Quatro botões predefinidos (`1`, `2`, `5`, `10`) para seleção instantânea do valor da aposta.
* **Botão Principal de Ação (Dinâmico):** Muda de cor e função conforme o estado do jogo:
  * **Verde (`PLACE BET`):** Disponível antes da rodada começar ou enquanto a rodada atual está em curso (para agendar a aposta da próxima rodada).
  * **Vermelho (`CANCEL`):** Aparece após clicar em *Place Bet* antes do início da rodada, permitindo cancelar a aposta sem penalidade.
  * **Amarelo/Laranja (`CASH OUT $X.XX`):** Ativo durante o voo, exibindo em tempo real o valor exato que o jogador receberá se sacar naquele instante (Valor Apostado $\times$ Multiplicador Atual).
* **Chave *Autoplay*:** Interruptor (*toggle*) no canto inferior direito de cada painel para ativar apostas automáticas.

---

## 4. Mecânica e Funcionamento do Jogo

### 4.1. Ciclo de uma Rodada
1. **Janela de Apostas (~5 segundos):** A hélice central carrega o anel verde. Os jogadores definem os valores nos Painéis 1 e/ou 2 e clicam em `PLACE BET`.
2. **Decolagem ($1.00\text{x}$):** O círculo desaparece, o avião inicia o movimento e o multiplicador começa a subir a partir de $1.00\text{x}$.
3. **Tomada de Decisão:** O jogador deve clicar em `CASH OUT` antes que o avião voe para longe.
   * **Se sacar a tempo:** O prêmio é creditado imediatamente no saldo. O cálculo segue a fórmula:
     $$\text{Retorno Total} = \text{Valor da Aposta} \times \text{Multiplicador no Momento do Saque}$$
   * **Se não sacar antes do *Crash*:** A rodada encerra (`Round is over`) e o valor apostado naquele painel é perdido.
4. **Aposta Antecipada (Fila):** Durante uma rodada em andamento, o jogador já pode clicar em `PLACE BET` para deixar sua aposta agendada para o próximo voo.

### 4.2. Estratégia de Dupla Aposta
Como os dois painéis operam de forma autônoma, o jogador pode executar táticas combinadas na mesma rodada (como demonstrado no vídeo):
* **Exemplo observado no vídeo:** Apostar `$ 6` no Painel 1 e realizar um saque seguro e rápido em $1.18\text{x}$ (garantindo `$ 7.08`), enquanto mantém `$ 3` no Painel 2 para buscar multiplicadores maiores, sacando em $1.77\text{x}$ (`$ 5.31`).

---

## 5. Sistema de *Autoplay* e Configurações *PRO*

Ao ativar o interruptor **Autoplay** em qualquer um dos painéis, abre-se um modal completo de automação com os seguintes parâmetros:

### 5.1. Configurações Básicas de Automação
* **Rounds (Número de Rodadas):** Seleção rápida entre `5`, `10`, `30`, `50` ou `100` rodadas consecutivas.
* **Total Amount:** Exibe automaticamente o custo total reservado para a série (ex: `10` rodadas de `$ 4` = `Total Amount: $40.00`).
* **Auto Cash Out (Saque Automático):** Permite definir um multiplicador alvo (ex: `x2.87` ou `x8.00`) usando botões `-`/`+` ou a barra deslizante (*slider* que vai até `100`). Quando o avião atinge exatamente esse multiplicador, o sistema realiza o saque automaticamente.
* **Botão `START AUTOPLAY`:** Inicia a sequência. Durante a execução, o botão principal do painel muda para vermelho com o texto `STOP AUTOPLAY` e um contador regressivo de rodadas restantes (ex: `9`), além de exibir a meta configurada (ex: `2.87x`) e um ícone de chave inglesa para edição rápida.

### 5.2. Configurações Avançadas (`Open PRO Settings`)
Ao expandir as opções avançadas no modal, o jogador tem acesso a regras de gerenciamento de banca baseadas em progressão:
* **When Winning (Ao Ganhar):** Permite escolher entre manter a aposta base (`Reset`) ou aumentar a aposta seguinte em uma porcentagem específica (`Increase by [X] %`).
* **When Losing (Ao Perder):** Permite resetar para o valor inicial (`Reset`) ou aplicar progressão percentual após uma perda (`Increase by [X] %` — base para estratégias como Martingale).
* **Stop at any Win (Parar em qualquer vitória):** Interruptor que encerra o ciclo de *Autoplay* imediatamente assim que o jogador obtiver um saque bem-sucedido.

---

## 6. Informações Técnicas de Rodapé
Na barra inferior da área do jogo (acima da barra de endereço do navegador), são exibidos metadados essenciais para auditoria e controle de sessão:
* **Identificação:** `Turbo Games · Aero` (canto inferior esquerdo).
* **Data e Hora do Servidor:** Timestamp completo com segundos (ex: `11 Dec, 2026 | 17:40:46` no canto inferior direito), garantindo transparência e registro exato de cada rodada.