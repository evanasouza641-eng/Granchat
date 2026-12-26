import { FormEvent, KeyboardEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  Check,
  CheckCheck,
  ChevronRight,
  ImagePlus,
  LoaderCircle,
  LogOut,
  MessageCircle,
  Plus,
  Phone,
  Search,
  Send,
  ShieldCheck,
  Smile,
  X,
  Video,
} from 'lucide-react'
import type { Session } from '@supabase/supabase-js'
import { isSupabaseConfigured, supabase, usernameEmail } from './lib/supabase'
import { Avatar } from './components/Avatar'
import CallOverlay from './CallOverlay'
import { useCall } from './lib/useCall'
import type { Conversation, Message, Profile } from './types'

type AuthMode = 'login' | 'signup'

const QUICK_EMOJIS = ['😀', '😂', '😊', '😍', '🤔', '🙌', '👏', '👍', '👎', '🙏', '💚', '❤️', '🎉', '🔥', '✨', '💡', '✅', '👀', '🚀', '💪', '🤝', '☕', '📌', '🫡']

function getMediaUrl(path: string | null) {
  if (!supabase || !path) return ''
  return supabase.storage.from('chat-media').getPublicUrl(path).data.publicUrl
}

function formatTime(value: string | null) {
  if (!value) return ''
  const date = new Date(value)
  const today = new Date()
  if (date.toDateString() === today.toDateString()) {
    return new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' }).format(date)
  }
  return new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' }).format(date)
}

function AuthScreen() {
  const [mode, setMode] = useState<AuthMode>('login')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const normalizedUsername = username.trim().toLowerCase().replace(/^@/, '')
  const validUsername = /^[a-z0-9_]{3,24}$/.test(normalizedUsername)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase) return
    setError('')
    setNotice('')
    if (!validUsername) {
      setError('Use de 3 a 24 caracteres: letras, números ou _')
      return
    }
    if (password.length < 8) {
      setError('A senha precisa ter pelo menos 8 caracteres.')
      return
    }

    setBusy(true)
    try {
      if (mode === 'signup') {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: usernameEmail(normalizedUsername),
          password,
          options: {
            data: {
              username: normalizedUsername,
              display_name: displayName.trim() || normalizedUsername,
            },
          },
        })
        if (signUpError) throw signUpError
        if (!data.session) {
          setNotice('Conta criada. Para entrar sem e-mail, desative a confirmação de e-mail nas configurações do Supabase e cadastre-se novamente.')
        }
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: usernameEmail(normalizedUsername),
          password,
        })
        if (signInError) throw signInError
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Não foi possível autenticar. Tente novamente.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="auth-page">
      <div className="auth-card">
        <div className="auth-brand">
          <div className="brand-mark"><MessageCircle size={23} strokeWidth={2.4} /></div>
          <span>gran<span className="brand-light">chat</span></span>
        </div>
        <div className="auth-copy">
          <span className="eyebrow">COMUNICAÇÃO DE TRABALHO, SEM RUÍDO</span>
          <h1>{mode === 'login' ? 'Bom ter você por aqui.' : 'Seu espaço começa aqui.'}</h1>
          <p>{mode === 'login' ? 'Entre para continuar a conversa.' : 'Converse com seu time. Sem telefone, sem complicação.'}</p>
        </div>

        <form className="auth-form" onSubmit={submit}>
          {mode === 'signup' && (
            <label className="field-label">
              Como podemos te chamar?
              <input
                autoComplete="name"
                maxLength={48}
                onChange={(event) => setDisplayName(event.target.value)}
                placeholder="Seu nome"
                value={displayName}
              />
            </label>
          )}
          <label className="field-label">
            Nome de usuário
            <div className="username-field">
              <span>@</span>
              <input
                autoCapitalize="none"
                autoComplete="username"
                maxLength={25}
                onChange={(event) => setUsername(event.target.value.replace(/^@/, ''))}
                placeholder="seuusuario"
                required
                value={username}
              />
            </div>
          </label>
          <label className="field-label">
            Senha
            <input
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              minLength={8}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Pelo menos 8 caracteres"
              required
              type="password"
              value={password}
            />
          </label>
          {error && <p className="form-message form-error" role="alert">{error}</p>}
          {notice && <p className="form-message form-notice" role="status">{notice}</p>}
          {!isSupabaseConfigured && (
            <p className="form-message form-notice" role="status">
              Configure <code>VITE_SUPABASE_URL</code> e <code>VITE_SUPABASE_ANON_KEY</code> para começar.
            </p>
          )}
          <button className="primary-button auth-submit" disabled={busy || !isSupabaseConfigured} type="submit">
            {busy ? <LoaderCircle className="spin" size={18} /> : mode === 'login' ? 'Entrar na conta' : 'Criar minha conta'}
            {!busy && <ChevronRight size={17} />}
          </button>
        </form>
        <div className="auth-switch">
          {mode === 'login' ? 'Ainda não tem uma conta?' : 'Já tem uma conta?'}
          <button
            onClick={() => {
              setMode(mode === 'login' ? 'signup' : 'login')
              setError('')
              setNotice('')
            }}
            type="button"
          >
            {mode === 'login' ? 'Criar conta' : 'Fazer login'}
          </button>
        </div>
        <div className="auth-foot"><ShieldCheck size={15} /> Conversas protegidas e privadas</div>
      </div>
      <div className="auth-decoration decoration-one" />
      <div className="auth-decoration decoration-two" />
    </main>
  )
}

function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [checkingSession, setCheckingSession] = useState(true)
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [activeConversation, setActiveConversation] = useState<Conversation | null>(null)
  const [messages, setMessages] = useState<Message[]>([])
  const [loadingConversations, setLoadingConversations] = useState(false)
  const [loadingMessages, setLoadingMessages] = useState(false)
  const [messageText, setMessageText] = useState('')
  const [search, setSearch] = useState('')
  const [showNewChat, setShowNewChat] = useState(false)
  const [profileSearch, setProfileSearch] = useState('')
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [searchingProfiles, setSearchingProfiles] = useState(false)
  const [openingConversation, setOpeningConversation] = useState<string | null>(null)
  const [pageError, setPageError] = useState('')
  const [mobileChatOpen, setMobileChatOpen] = useState(false)
  const [showEmojiPicker, setShowEmojiPicker] = useState(false)
  const [uploadingMedia, setUploadingMedia] = useState(false)
  const endOfMessages = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const user = session?.user
  const call = useCall(
    conversations.map((conversation) => ({
      id: conversation.id,
      contactId: conversation.contact.id,
      contactName: conversation.contact.display_name,
    })),
    user?.id,
    setPageError,
  )

  useEffect(() => {
    if (!supabase) {
      setCheckingSession(false)
      return
    }
    supabase.auth.getSession().then(({ data, error }) => {
      if (error) setPageError(error.message)
      setSession(data.session)
      setCheckingSession(false)
    })
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession)
      setPageError('')
    })
    return () => subscription.unsubscribe()
  }, [])

  const loadConversations = useCallback(async () => {
    if (!supabase || !user) return
    setLoadingConversations(true)
    setPageError('')
    try {
      const { data, error } = await supabase
        .from('conversations')
        .select('id,user_one,user_two,updated_at,last_message,last_message_at,last_message_sender_id')
        .or(`user_one.eq.${user.id},user_two.eq.${user.id}`)
        .order('last_message_at', { ascending: false, nullsFirst: false })
        .order('updated_at', { ascending: false })
      if (error) throw error
      const rows = data ?? []
      const contactIds = rows.map((row) => row.user_one === user.id ? row.user_two : row.user_one)
      const { data: contactData, error: profileError } = contactIds.length
        ? await supabase.from('profiles').select('id,username,display_name,avatar_url').in('id', contactIds)
        : { data: [], error: null }
      if (profileError) throw profileError
      const contactMap = new Map((contactData ?? []).map((profile) => [profile.id, profile as Profile]))
      const nextConversations = rows.flatMap((row) => {
        const contactId = row.user_one === user.id ? row.user_two : row.user_one
        const contact = contactMap.get(contactId)
        return contact ? [{ ...row, contact } as Conversation] : []
      })
      setConversations(nextConversations)
      setActiveConversation((active) => active ? nextConversations.find((item) => item.id === active.id) ?? active : null)
    } catch (caught) {
      setPageError(caught instanceof Error ? caught.message : 'Não foi possível carregar as conversas.')
    } finally {
      setLoadingConversations(false)
    }
  }, [user])

  useEffect(() => {
    if (!user) {
      setConversations([])
      setActiveConversation(null)
      return
    }
    void loadConversations()
  }, [user, loadConversations])

  useEffect(() => {
    if (!supabase || !user) return
    const client = supabase
    const channel = client
      .channel(`conversation-list-${user.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, () => {
        void loadConversations()
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'conversations' }, () => {
        void loadConversations()
      })
      .subscribe()
    return () => { void client.removeChannel(channel) }
  }, [user, loadConversations])

  useEffect(() => {
    if (!supabase || !activeConversation) {
      setMessages([])
      return
    }
    const client = supabase
    let isCurrent = true
    setLoadingMessages(true)
    setPageError('')
    client
      .from('messages')
      .select('id,conversation_id,sender_id,body,created_at,media_path,media_type,media_name')
      .eq('conversation_id', activeConversation.id)
      .order('created_at', { ascending: true })
      .then(({ data, error }) => {
        if (!isCurrent) return
        if (error) setPageError(error.message)
        else setMessages((data ?? []) as Message[])
        setLoadingMessages(false)
      })

    const channel = client
      .channel(`messages-${activeConversation.id}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages', filter: `conversation_id=eq.${activeConversation.id}` },
        (payload) => {
          const incoming = payload.new as Message
          setMessages((current) => current.some((item) => item.id === incoming.id) ? current : [...current, incoming])
        },
      )
      .subscribe()
    return () => {
      isCurrent = false
      void client.removeChannel(channel)
    }
  }, [activeConversation?.id])

  useEffect(() => {
    endOfMessages.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages, activeConversation?.id])

  useEffect(() => {
    if (!supabase || !showNewChat || profileSearch.trim().length < 2) {
      setProfiles([])
      return
    }
    const client = supabase
    let isCurrent = true
    setSearchingProfiles(true)
    const query = profileSearch.trim().replace(/^@/, '').toLowerCase()
    const timer = window.setTimeout(async () => {
      const { data, error } = await client
        .from('profiles')
        .select('id,username,display_name,avatar_url')
        .ilike('username', `${query}%`)
        .neq('id', user?.id ?? '')
        .order('username')
        .limit(12)
      if (!isCurrent) return
      if (error) setPageError(error.message)
      setProfiles((data ?? []) as Profile[])
      setSearchingProfiles(false)
    }, 220)
    return () => {
      isCurrent = false
      window.clearTimeout(timer)
    }
  }, [profileSearch, showNewChat, user?.id])

  const filteredConversations = useMemo(() => {
    const query = search.trim().replace(/^@/, '').toLowerCase()
    if (!query) return conversations
    return conversations.filter((conversation) =>
      conversation.contact.display_name.toLowerCase().includes(query) ||
      conversation.contact.username.toLowerCase().includes(query) ||
      (conversation.last_message ?? '').toLowerCase().includes(query),
    )
  }, [conversations, search])

  async function openConversation(profile: Profile) {
    if (!supabase) return
    setOpeningConversation(profile.id)
    setPageError('')
    try {
      const { data, error } = await supabase.rpc('create_direct_conversation', {
        target_user_id: profile.id,
      })
      if (error) throw error
      await loadConversations()
      const result = await supabase
        .from('conversations')
        .select('id,user_one,user_two,updated_at,last_message,last_message_at,last_message_sender_id')
        .eq('id', data)
        .single()
      if (result.error) throw result.error
      const conversation: Conversation = { ...result.data, contact: profile }
      setConversations((current) => [conversation, ...current.filter((item) => item.id !== conversation.id)])
      setActiveConversation(conversation)
      setMobileChatOpen(true)
      setShowNewChat(false)
      setProfileSearch('')
    } catch (caught) {
      setPageError(caught instanceof Error ? caught.message : 'Não foi possível iniciar a conversa.')
    } finally {
      setOpeningConversation(null)
    }
  }

  async function sendMessage(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault()
    const body = messageText.trim()
    if (!supabase || !user || !activeConversation || !body) return
    setMessageText('')
    const { data, error } = await supabase
      .from('messages')
      .insert({ conversation_id: activeConversation.id, sender_id: user.id, body })
      .select('id,conversation_id,sender_id,body,created_at,media_path,media_type,media_name')
      .single()
    if (error) {
      setMessageText(body)
      setPageError(error.message)
      return
    }
    setMessages((current) => current.some((message) => message.id === data.id) ? current : [...current, data as Message])
    void loadConversations()
    inputRef.current?.focus()
  }

  function handleComposerKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      void sendMessage()
    }
  }

  function insertEmoji(emoji: string) {
    const input = inputRef.current
    const start = input?.selectionStart ?? messageText.length
    const end = input?.selectionEnd ?? messageText.length
    const nextText = `${messageText.slice(0, start)}${emoji}${messageText.slice(end)}`
    setMessageText(nextText)
    setShowEmojiPicker(false)
    window.requestAnimationFrame(() => {
      input?.focus()
      input?.setSelectionRange(start + emoji.length, start + emoji.length)
    })
  }

  async function uploadMedia(file: File) {
    if (!supabase || !user || !activeConversation) return
    const mediaType = file.type.startsWith('image/') ? 'image' : file.type.startsWith('video/') ? 'video' : null
    if (!mediaType) {
      setPageError('Escolha um arquivo de imagem ou vídeo compatível.')
      return
    }
    if (file.size > 100 * 1024 * 1024) {
      setPageError('O arquivo deve ter no máximo 100 MB.')
      return
    }
    const allowedTypes = new Set([
      'image/jpeg', 'image/png', 'image/gif', 'image/webp',
      'video/mp4', 'video/webm', 'video/quicktime',
    ])
    if (!allowedTypes.has(file.type)) {
      setPageError('Formato não aceito. Use JPEG, PNG, GIF, WebP, MP4, WebM ou MOV.')
      return
    }

    setUploadingMedia(true)
    setPageError('')
    const extension = file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10)
      || (mediaType === 'image' ? 'jpg' : 'mp4')
    const objectPath = `${activeConversation.id}/${user.id}/${crypto.randomUUID()}.${extension}`
    try {
      const { error: uploadError } = await supabase.storage
        .from('chat-media')
        .upload(objectPath, file, { cacheControl: '3600', contentType: file.type, upsert: false })
      if (uploadError) throw uploadError

      const { data, error } = await supabase
        .from('messages')
        .insert({
          conversation_id: activeConversation.id,
          sender_id: user.id,
          body: '',
          media_path: objectPath,
          media_type: mediaType,
          media_name: file.name,
        })
        .select('id,conversation_id,sender_id,body,created_at,media_path,media_type,media_name')
        .single()
      if (error) {
        const { error: cleanupError } = await supabase.storage.from('chat-media').remove([objectPath])
        if (cleanupError) {
          throw new Error(`${error.message} O arquivo enviado não pôde ser removido: ${cleanupError.message}`)
        }
        throw error
      }
      setMessages((current) => current.some((message) => message.id === data.id) ? current : [...current, data as Message])
      void loadConversations()
    } catch (caught) {
      setPageError(caught instanceof Error ? caught.message : 'Não foi possível enviar o arquivo.')
    } finally {
      setUploadingMedia(false)
    }
  }

  async function signOut() {
    if (!supabase) return
    const { error } = await supabase.auth.signOut()
    if (error) setPageError(error.message)
    else setMobileChatOpen(false)
  }

  if (checkingSession) {
    return <main className="loading-screen"><LoaderCircle className="spin" size={24} /><span>Preparando seu espaço...</span></main>
  }
  if (!session) return <AuthScreen />

  const ownProfile = {
    id: user?.id ?? '',
    username: (user?.user_metadata.username as string | undefined) ?? user?.email?.split('@')[0] ?? 'voce',
    display_name: (user?.user_metadata.display_name as string | undefined) ?? user?.email?.split('@')[0] ?? 'Você',
    avatar_url: null,
  }

  return (
    <main className="workspace">
      <section className={`conversation-panel ${mobileChatOpen ? 'mobile-hidden' : ''}`}>
        <header className="list-header">
          <div className="list-brand">
            <div className="brand-mark brand-mark-small"><MessageCircle size={18} strokeWidth={2.5} /></div>
            <span>gran<span className="brand-light">chat</span></span>
          </div>
          <div className="header-actions">
            <button aria-label="Nova conversa" className="icon-button new-chat-button" onClick={() => setShowNewChat(true)} title="Nova conversa">
              <Plus size={21} />
            </button>
            <button aria-label="Sair da conta" className="icon-button" onClick={() => void signOut()} title="Sair">
              <LogOut size={18} />
            </button>
          </div>
        </header>
        <div className="list-intro">
          <div>
            <span className="eyebrow">SEU ESPAÇO DE TRABALHO</span>
            <h1>Conversas</h1>
          </div>
          <span className="conversation-count">{conversations.length.toString().padStart(2, '0')}</span>
        </div>
        <div className="search-box">
          <Search size={17} />
          <input
            aria-label="Buscar conversas"
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Buscar conversa..."
            value={search}
          />
          {search && <button aria-label="Limpar busca" className="clear-search" onClick={() => setSearch('')}><X size={15} /></button>}
          {!search && <kbd>⌘ K</kbd>}
        </div>
        {pageError && <div className="inline-error" role="alert">{pageError}</div>}
        <div className="conversation-list">
          {loadingConversations && conversations.length === 0 ? (
            <div className="list-state"><LoaderCircle className="spin" size={19} />Carregando conversas...</div>
          ) : filteredConversations.length ? filteredConversations.map((conversation) => (
            <button
              className={`conversation-row ${activeConversation?.id === conversation.id ? 'conversation-active' : ''}`}
              key={conversation.id}
              onClick={() => {
                setActiveConversation(conversation)
                setMobileChatOpen(true)
              }}
            >
              <Avatar profile={conversation.contact} />
              <span className="conversation-copy">
                <span className="conversation-title">
                  <strong>{conversation.contact.display_name}</strong>
                  <time>{formatTime(conversation.last_message_at)}</time>
                </span>
                <span className="conversation-preview">
                  <span>{conversation.last_message_sender_id === user?.id ? 'Você: ' : ''}{conversation.last_message || `@${conversation.contact.username}`}</span>
                  {conversation.last_message_sender_id === user?.id && conversation.last_message_at && <CheckCheck size={14} className="read-check" />}
                </span>
              </span>
            </button>
          )) : (
            <div className="empty-list">
              <div className="empty-icon"><MessageCircle size={21} /></div>
              <strong>{search ? 'Nenhum resultado' : 'Comece uma conversa'}</strong>
              <span>{search ? 'Tente buscar por outro nome.' : 'Encontre alguém do seu time pelo @usuário.'}</span>
              {!search && <button className="text-action" onClick={() => setShowNewChat(true)}><Plus size={15} /> Nova conversa</button>}
            </div>
          )}
        </div>
        <footer className="user-footer">
          <Avatar profile={ownProfile} size="small" />
          <div className="user-footer-copy">
            <strong>{ownProfile.display_name}</strong>
            <span>@{ownProfile.username}</span>
          </div>
          <span className="online-indicator" title="Conectado" />
        </footer>
      </section>

      <section className={`chat-panel ${mobileChatOpen ? 'mobile-visible' : ''}`}>
        {activeConversation ? (
          <>
            <header className="chat-header">
              <button aria-label="Voltar às conversas" className="icon-button back-button" onClick={() => setMobileChatOpen(false)}>
                <ArrowLeft size={20} />
              </button>
              <Avatar profile={activeConversation.contact} size="small" />
              <div className="chat-contact">
                <strong>{activeConversation.contact.display_name}</strong>
                <span>@{activeConversation.contact.username}</span>
              </div>
              <div className="chat-call-actions">
                <button
                  aria-label="Ligar por voz"
                  className="icon-button"
                  disabled={!call.readyConversationIds.has(activeConversation.id) || call.status !== 'idle'}
                  onClick={() => void call.startCall({
                    id: activeConversation.id,
                    contactId: activeConversation.contact.id,
                    contactName: activeConversation.contact.display_name,
                  }, 'voice')}
                  title="Ligação de voz"
                  type="button"
                >
                  <Phone size={18} />
                </button>
                <button
                  aria-label="Ligar por vídeo"
                  className="icon-button"
                  disabled={!call.readyConversationIds.has(activeConversation.id) || call.status !== 'idle'}
                  onClick={() => void call.startCall({
                    id: activeConversation.id,
                    contactId: activeConversation.contact.id,
                    contactName: activeConversation.contact.display_name,
                  }, 'video')}
                  title="Ligação de vídeo"
                  type="button"
                >
                  <Video size={18} />
                </button>
              </div>
              <span className="chat-secure"><ShieldCheck size={15} /> Privado</span>
            </header>
            {pageError && (
              <div className="chat-error" role="alert">
                <span>{pageError}</span>
                <button aria-label="Dispensar aviso" onClick={() => setPageError('')} type="button"><X size={15} /></button>
              </div>
            )}
            <div className="message-area">
              <div className="chat-day-label"><span>CONVERSA DIRETA</span></div>
              {loadingMessages ? (
                <div className="chat-loading"><LoaderCircle className="spin" size={20} /></div>
              ) : messages.length ? (
                <div className="message-stack">
                  {messages.map((message, index) => {
                    const mine = message.sender_id === user?.id
                    const previous = messages[index - 1]
                    const showSender = !previous || previous.sender_id !== message.sender_id
                    const mediaUrl = getMediaUrl(message.media_path)
                    return (
                      <div className={`message-line ${mine ? 'message-own' : 'message-incoming'} ${showSender ? 'message-first' : ''}`} key={message.id}>
                        {!mine && showSender && <Avatar profile={activeConversation.contact} size="small" />}
                        <div className="message-content">
                          {!mine && showSender && <span className="message-sender">{activeConversation.contact.display_name}</span>}
                          <div className={`message-bubble ${message.media_path ? 'message-with-media' : ''}`}>
                            {mediaUrl && message.media_type === 'image' && (
                              <img
                                alt={message.media_name || 'Imagem enviada'}
                                className="message-media-image"
                                loading="lazy"
                                src={mediaUrl}
                              />
                            )}
                            {mediaUrl && message.media_type === 'video' && (
                              <video
                                aria-label={message.media_name || 'Vídeo enviado'}
                                className="message-media-video"
                                controls
                                playsInline
                                preload="metadata"
                                src={mediaUrl}
                              />
                            )}
                            {message.body && <span className="message-text">{message.body}</span>}
                            <span className="message-meta">
                              <time>{formatTime(message.created_at)}</time>
                              {mine && <Check size={13} />}
                            </span>
                          </div>
                        </div>
                      </div>
                    )
                  })}
                  <div ref={endOfMessages} />
                </div>
              ) : (
                <div className="chat-empty">
                  <div className="chat-empty-avatar"><Avatar profile={activeConversation.contact} size="large" /></div>
                  <span className="eyebrow">UMA NOVA CONVERSA</span>
                  <h2>Oi, {activeConversation.contact.display_name.split(' ')[0]} 👋</h2>
                  <p>Esta conversa é só entre vocês. Que tal dar o primeiro oi?</p>
                </div>
              )}
            </div>
            <form className="composer" onSubmit={(event) => void sendMessage(event)}>
              <div className="composer-box">
                <input
                  ref={fileInputRef}
                  accept="image/jpeg,image/png,image/gif,image/webp,video/mp4,video/webm,video/quicktime"
                  aria-label="Selecionar foto ou vídeo"
                  className="visually-hidden"
                  onChange={(event) => {
                    const file = event.currentTarget.files?.[0]
                    if (file) void uploadMedia(file)
                    event.currentTarget.value = ''
                  }}
                  type="file"
                />
                <button
                  aria-label="Anexar foto ou vídeo"
                  className="composer-tool-button"
                  disabled={uploadingMedia}
                  onClick={() => fileInputRef.current?.click()}
                  title="Anexar foto ou vídeo"
                  type="button"
                >
                  {uploadingMedia ? <LoaderCircle className="spin" size={18} /> : <ImagePlus size={19} />}
                </button>
                <div className="emoji-picker-wrap">
                  <button
                    aria-expanded={showEmojiPicker}
                    aria-label="Abrir seletor de emojis"
                    className="composer-tool-button"
                    onClick={() => setShowEmojiPicker((visible) => !visible)}
                    title="Emojis"
                    type="button"
                  >
                    <Smile size={19} />
                  </button>
                  {showEmojiPicker && (
                    <div aria-label="Emojis rápidos" className="emoji-picker" role="dialog">
                      {QUICK_EMOJIS.map((emoji) => (
                        <button
                          aria-label={`Inserir emoji ${emoji}`}
                          key={emoji}
                          onClick={() => insertEmoji(emoji)}
                          title={emoji}
                          type="button"
                        >
                          {emoji}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <input
                  ref={inputRef}
                  aria-label="Digite uma mensagem"
                  autoComplete="off"
                  maxLength={4000}
                  onChange={(event) => setMessageText(event.target.value)}
                  onKeyDown={handleComposerKey}
                  placeholder={`Mensagem para ${activeConversation.contact.display_name.split(' ')[0]}...`}
                  value={messageText}
                />
                <button aria-label="Enviar mensagem" className="send-button" disabled={!messageText.trim()} type="submit">
                  <Send size={17} />
                </button>
              </div>
              <span className="composer-hint">Enter para enviar <span>·</span> Suas mensagens são privadas</span>
            </form>
          </>
        ) : (
          <div className="welcome-panel">
            <div className="welcome-art">
              <div className="art-orbit orbit-one" />
              <div className="art-orbit orbit-two" />
              <div className="art-bubble bubble-back"><span /></div>
              <div className="art-bubble bubble-front"><span /><span /><span /></div>
              <div className="art-spark spark-one">✳</div>
              <div className="art-spark spark-two">✦</div>
            </div>
            <span className="eyebrow">MENOS RUÍDO. MAIS TRABALHO.</span>
            <h2>Conversa boa<br />faz o trabalho fluir.</h2>
            <p>Escolha uma conversa ou comece uma nova com alguém do seu time.</p>
            <button className="primary-button welcome-button" onClick={() => setShowNewChat(true)}><Plus size={17} /> Iniciar conversa</button>
            <div className="welcome-foot"><ShieldCheck size={15} /> Um espaço privado, só seu time</div>
          </div>
        )}
      </section>

      {showNewChat && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowNewChat(false) }}>
          <section aria-labelledby="new-chat-title" aria-modal="true" className="new-chat-modal" role="dialog">
            <header className="modal-header">
              <div>
                <span className="eyebrow">CONECTE-SE COM SEU TIME</span>
                <h2 id="new-chat-title">Nova conversa</h2>
              </div>
              <button aria-label="Fechar" className="icon-button" onClick={() => setShowNewChat(false)}><X size={19} /></button>
            </header>
            <div className="modal-search">
              <Search size={18} />
              <span>@</span>
              <input
                autoCapitalize="none"
                autoFocus
                onChange={(event) => setProfileSearch(event.target.value.replace(/^@/, ''))}
                placeholder="Buscar por nome de usuário"
                value={profileSearch}
              />
            </div>
            <div className="profile-results">
              {profileSearch.trim().length < 2 ? (
                <div className="search-prompt"><div className="search-prompt-icon"><Search size={19} /></div><span>Digite pelo menos 2 caracteres para buscar alguém.</span></div>
              ) : searchingProfiles ? (
                <div className="list-state"><LoaderCircle className="spin" size={19} />Buscando pessoas...</div>
              ) : profiles.length ? profiles.map((profile) => (
                <button className="profile-result" key={profile.id} onClick={() => void openConversation(profile)} disabled={openingConversation !== null}>
                  <Avatar profile={profile} />
                  <span className="profile-result-copy"><strong>{profile.display_name}</strong><span>@{profile.username}</span></span>
                  {openingConversation === profile.id ? <LoaderCircle className="spin" size={18} /> : <ChevronRight size={18} />}
                </button>
              )) : (
                <div className="search-prompt"><div className="search-prompt-icon"><Search size={19} /></div><strong>Ninguém encontrado</strong><span>Confira o @usuário e tente novamente.</span></div>
              )}
            </div>
            <footer className="modal-foot"><ShieldCheck size={15} /> Apenas pessoas cadastradas no Granchat</footer>
          </section>
        </div>
      )}
      {call.call && (
        <CallOverlay
          call={call.call}
          cameraOff={call.cameraOff}
          duration={call.duration}
          localStream={call.localStream}
          muted={call.muted}
          onAccept={() => void call.acceptCall()}
          onEnd={() => void call.endCall()}
          onReject={() => void call.rejectCall()}
          onToggleCamera={call.toggleCamera}
          onToggleMute={call.toggleMute}
          profile={conversations.find((item) => item.id === call.call?.id)?.contact ?? {
            id: call.call.contactId,
            username: call.call.contactName,
            display_name: call.call.contactName,
            avatar_url: null,
          }}
          remoteStream={call.remoteStream}
          status={call.status}
        />
      )}
    </main>
  )
}

export default App
