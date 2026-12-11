# Guia técnico do Velox MC

Launcher desktop para Minecraft, com interface React + TypeScript + Vite e núcleo nativo em Rust/Tauri 2. O instalador distribuído hoje é Windows (NSIS). O projeto não é afiliado à Mojang ou à Microsoft.

## Primeiros passos no Windows

- Baixe o instalador em [GitHub Releases](https://github.com/soumatheusmatos/velox-mc-launcher/releases), escolha uma instância e entre com uma conta Microsoft licenciada para iniciar Minecraft Java. O Java necessário depende da versão do jogo; o launcher detecta instalações locais. A integração Bedrock abre uma instalação Windows existente e não substitui o jogo.
- Para desenvolvimento: Node.js 22, npm, Rust stable, Visual Studio C++ Build Tools e WebView2. Rode `npm ci` na raiz. Use `npm run dev` para ver a interface, `npm run tauri dev` para testar comandos nativos e `npm run build` para validar o frontend. Empacote para testes com `npm run tauri build -- --bundles nsis`. Testar só no navegador não valida login, cofre ou execução do jogo.

## Arquitetura

| Camada | Arquivos | Responsabilidade |
|---|---|---|
| Interface | [App.tsx](../src/App.tsx), [componentes](../src/components) | Instâncias, contas, catálogo, skins, HUD, console e progresso. |
| Ponte nativa | [lib.rs](../src-tauri/src/lib.rs) | Comandos Tauri para instalação, autenticação, lançamento e manutenção. |
| Identidade | [auth.rs](../src-tauri/src/auth.rs), [accounts.rs](../src-tauri/src/accounts.rs) | OAuth, Xbox Live/XSTS, licença Java, perfil e renovação; segredos no cofre do sistema. Perfil offline é local, não concede licença nem acesso a servidores que exigem autenticação. |
| Execução | [launcher.rs](../src-tauri/src/launcher.rs), [mc_runtime.rs](../src-tauri/src/mc_runtime.rs), [java.rs](../src-tauri/src/java.rs) | Preparação de arquivos do jogo, Java, loader, argumentos JVM e início do jogo. |
| Catálogo | [modrinth.rs](../src-tauri/src/modrinth.rs) | Pesquisa de mods e shaders, dependências e instalações por perfil. |
| Armazenamento | [cache.rs](../src-tauri/src/cache.rs) | Estado em VeloxLauncher/cache; instâncias isoladas em VeloxLauncher/instances. O JSON de contas contém metadados, não deve conter tokens. |
| Atualização | [updater.rs](../src-tauri/src/updater.rs), [build.yml](../.github/workflows/build.yml) | Consulta às releases e empacotamento Windows. |

A versão atual já oferece instâncias, preparação com Fabric, detecção de Java, ajustes de RAM/HUD, skins, console e integração optativa com Discord. Iris e shaders são configuração por instância. Controles visíveis na interface não implicam compatibilidade com toda versão ou todo pack.

## Login Microsoft: hoje e próximo passo

O botão inicia Device Code: o Velox abre o navegador e espera autorização. Depois, Rust troca os tokens com Xbox e Minecraft, valida a licença Java, busca o perfil e só então salva a sessão. O Client ID do Entra/Azure é o identificador **público** da aplicação aprovada; não é senha, não precisa ser digitado pelo jogador e não deve ser confundido com um client secret. Nunca embarque um client secret no launcher.

**Falha observada na 0.8.0:** o login e a consulta de perfil passam, mas o conjunto de credenciais não cabe em uma entrada do Gerenciador de Credenciais do Windows. A correção nesta branch divide o conjunto em entradas binárias que respeitam o [limite do Windows](https://learn.microsoft.com/en-us/windows/win32/api/wincred/ns-wincred-credentialw), lê sessões antigas e só troca a referência depois de gravar as novas partes. Isso não altera licença, conta Microsoft ou o cadastro no Azure. Só considere o hotfix aprovado depois de testar no Windows.

**UX proposta:** usar o Client ID aprovado como padrão, mover edição para configurações avançadas e avaliar Authorization Code + PKCE no navegador do sistema com retorno loopback, `state` validado, tempo limite e encerramento do callback. Validar a cadeia Xbox/Minecraft com esse mesmo App ID antes de substituir o fluxo atual. Manter Device Code como alternativa com copiar código e cancelar. A Microsoft [não oferece link com código preenchido para Device Code](https://learn.microsoft.com/pt-br/entra/identity-platform/v2-oauth2-device-code); não automatizar o preenchimento na página. Consulte o [fluxo oficial com PKCE](https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-auth-code-flow).

## Roadmap

1. **Aba Shaders.** Já existe gestão em Mods & Shaders > Shaders. Dar destaque numa aba própria, mostrar versão/Iris e separar baixar de ativar. Ativação, desativação e remoção têm efeito apenas naquela instância; trocar shader não deve alterar os mods do pack.
2. **Aba Modpacks.** Adicionar catálogo Modrinth e importação de `.mrpack`. Começar por Fabric com suporte declarado por versão. Mostrar origem, loader, dependências, tamanho e versão antes de instalar. Validar manifesto, hashes, caminhos e limites de extração; preparar em staging e só ativar ao completar. Criar nova instância, preservar os saves e configurações existentes, oferecer cancelamento e não adicionar mods padrão automaticamente. Mods são código executável: exigir ação explícita para instalar.
3. **Ícone por instância.** Ícone sugerido pelo Modrinth, com cache local; alternativas originais em pixel art (TNT, bloco, estrela) e imagem PNG/WebP local com limite e redimensionamento. Prioridade: escolha do jogador → ícone do pack → padrão do Velox. Incluir “Restaurar ícone do pack” e evitar depender da rede para abrir a biblioteca.

## Segurança e próximos lançamentos

Prioridade antes de ampliar a distribuição: assinar e verificar os artefatos de atualização antes de executar; verificar integridade, destino e limites dos downloads; reforçar a validação dos comandos nativos e a política de conteúdo da interface. Tratar relatos de segurança em canal privado; nunca anexar senhas, tokens, códigos de dispositivo ou logs brutos a issues públicas. A revisão de código não é certificação de segurança.

O workflow existente publica no push para `main` e também permite disparo manual. Não dispare esse workflow para testar uma branch e não sobrescreva os artefatos de uma versão já publicada. Separar CI sem publicação do pipeline de release, restringir a publicação a tags protegidas, usar versão nova e manter os artefatos de cada versão imutáveis.

### Checklist de validação

- Build do frontend e compilação/testes Rust no Windows.
- Instalação limpa e atualização sobre a 0.8.0. Testar round-trip no cofre com tokens sintéticos maiores que uma entrada, legado, renovação e remoção. Não usar tokens reais em testes automatizados.
- Com uma conta própria e licenciada: entrar, ver perfil Java, abrir o jogo, reiniciar o app e renovar a sessão; confirmar que o perfil offline permanece separado.
- Testar Fabric e alternar shaders em duas instâncias. Para o futuro importador, simular download interrompido e confirmar que nenhuma instância anterior foi alterada.
- Documentar a licença e os créditos dos recursos distribuídos antes de redistribuir.
