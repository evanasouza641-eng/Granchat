# Granchat

Mensagens diretas privadas e canais em tempo real para equipes, sem números de telefone.

## Executar localmente

Requer Node.js 20.19+ ou 22.12+.

```sh
npm install
cp .env.example .env
npm run dev
```

Crie um projeto no [Supabase](https://supabase.com/), configure `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` no `.env` e aplique todas as migrações em `supabase/migrations/` pelo SQL Editor ou pela Supabase CLI. Não use a chave `service_role` no cliente.

Em **Authentication → Providers → Email**, desative **Confirm email**. A tela de cadastro pede somente username, nome de exibição opcional e senha; o app gera internamente `<username-em-minúsculas>@granchat.app` para o Supabase Auth. O trigger da migração cria o perfil, valida o formato e impõe username único. A confirmação por e-mail precisa estar desligada porque esse endereço é interno e não recebe mensagens.

## Recursos

- Cadastro/login exclusivamente com `@usuário` e senha.
- Busca de perfis e conversas diretas individuais.
- Canais para seguir e descobrir, com publicações de texto, links, fotos, vídeos e áudios; somente o proprietário publica.
- Fotos de perfil, solicitações de selo de verificação, suporte e notificações, com painel da equipe para análise e respostas.
- Mensagens diretas, publicações de canais, fotos, vídeos e áudios em tempo real, além de um seletor rápido de emojis.
- Ligações de voz e vídeo com WebRTC e sinalização Broadcast privada do Supabase Realtime.
- Uploads de mídia no bucket público `chat-media`, limitados a 100 MB e a formatos comuns de imagem, vídeo e áudio.
- PWA instalável, ícone, manifest, cache do shell e layout compatível com a safe area do iPhone.

Os buckets `chat-media` e `avatars` são públicos: qualquer pessoa com o link direto pode visualizar os arquivos. O envio de mídia exige autenticação e participação na conversa; avatares só podem ser enviados pelo próprio usuário. Ligações pedem permissão de microfone/câmera, exigem HTTPS fora de `localhost` e usam servidores STUN; para redes restritivas, configure um servidor TURN na infraestrutura WebRTC.

## Build

```sh
npm run build
npm run preview
```

Para instalar no iPhone, publique o app em HTTPS e use **Compartilhar → Adicionar à Tela de Início** no Safari.
