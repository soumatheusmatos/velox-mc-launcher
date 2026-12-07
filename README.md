# Velox MC Launcher

Launcher ultrarrápido para **Minecraft 1.21+** construído em **Tauri v2 (Rust) + React + TypeScript + Tailwind CSS**, focado em inicialização instantânea, motor gráfico otimizado de fábrica e experiência visual no estilo Lunar Client.

## Recursos

- **Inicialização instantânea:** A janela abre a partir do cache local (`startup_state.json`) sem bloqueios de rede; manifestos da Mojang são atualizados em segundo plano.
- **Engine otimizada de fábrica (sem modpack inchado):** Fabric Loader + **Sodium**, **Iris Shaders**, **Lithium**, **FerriteCore**, **ImmediatelyFast** e **Entity Culling** sincronizados em paralelo via API oficial do Modrinth.
- **Gerenciador de Skins no menu:** Visualização direta da skin no menu, troca entre modelo **Slim (3px)** e **Classic (4px)** e upload de skins PNG 64×64.
- **Client & HUD estilo Lunar Client:** Preview ao vivo e configuração para **Teclas (Keystrokes)**, FPS, CPS, Coordenadas, Ping, Armor HUD, Mira, Toggle Sprint, Fullbright e menu inicial customizado — salvo em `config/velox-client.json`.
- **Notificações simples e discretas** + detecção automática de **Java 21** com preset **Generational ZGC**.
- **Autenticação oficial:** Arquitetura preparada exclusivamente para **contas originais Microsoft/Mojang** (OAuth), respeitando o EULA do Minecraft.

## Como rodar

### Preview rápido da interface (Node.js)
```bash
npm install
npm run dev
```

### App nativo desktop (.exe / Tauri v2)
Requer [Rust](https://rustup.rs/) e Visual Studio C++ Build Tools (ou use o workflow automático em `.github/workflows/build.yml` no GitHub Actions):
```bash
npm run tauri dev
npm run tauri build
```
