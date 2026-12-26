import { FormEvent, KeyboardEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  BadgeCheck,
  Bell,
  Check,
  CheckCheck,
  ChevronRight,
  Headphones,
  ImagePlus,
  LoaderCircle,
  LogOut,
  Mic,
  MessageCircle,
  Plus,
  Phone,
  Radio,
  Search,
  Send,
  ShieldCheck,
  Smile,
  Trash2,
  X,
  Video,
  UserRound,
} from 'lucide-react'
import type { Session } from '@supabase/supabase-js'
import { isSupabaseConfigured, supabase, usernameEmail } from './lib/supabase'
import { Avatar } from './components/Avatar'
import ChannelsScreen from './ChannelsScreen'
import CallOverlay from './CallOverlay'
import { useCall } from './lib/useCall'
import type { Conversation, Message, Profile } from './types'

type AuthMode = 'login' | 'signup'
type VerificationRequest = {
  id: string
  user_id: string
  full_name: string
  reason: string
  proof_url: string
  status: 'pending' | 'approved' | 'rejected'
  created_at: string
  profiles: Pick<Profile, 'username' | 'avatar_url'> | Array<Pick<Profile, 'username' | 'avatar_url'>> | null
}
type SupportTicket = {
  id: string
  user_id: string
  subject: string
  message: string
  status: 'open' | 'answered'
  admin_reply: string | null
  created_at: string
  profiles: Pick<Profile, 'username'> | Array<Pick<Profile, 'username'>> | null
}
type UserNotification = {
  id: string
  user_id: string | null
  title: string
  message: string
  created_at: string
}

const QUICK_EMOJIS = ['😀', '😂', '😊', '😍', '🤔', '🙌', '👏', '👍', '👎', '🙏', '💚', '❤️', '🎉', '🔥', '✨', '💡', '✅', '👀', '🚀', '💪', '🤝', '☕', '📌', '🫡']

function BottomNavigation({
  route,
  unreadMessageCount,
  onNavigate,
}: {
  route: string
  unreadMessageCount: number
  onNavigate: (path: string) => void
}) {
  const activeTab = route === '/channels' ? '/channels' : route === '/profile' ? '/profile' : '/'
  return (
    <nav aria-label="Navegação principal" className="bottom-navigation">
      <button aria-current={activeTab === '/channels' ? 'page' : undefined} className={activeTab === '/channels' ? 'bottom-nav-active' : ''} onClick={() => onNavigate('/channels')} type="button">
        <Radio size={19} /><span>Canais</span>
      </button>
      <button aria-label={`Conversas${unreadMessageCount > 0 ? `, ${unreadMessageCount} mensagens não lidas` : ''}`} aria-current={activeTab === '/' ? 'page' : undefined} className={activeTab === '/' ? 'bottom-nav-active' : ''} onClick={() => onNavigate('/')} type="button">
        <span className="bottom-nav-icon"><MessageCircle size={19} />{unreadMessageCount > 0 && <span className="bottom-nav-badge">{unreadMessageCount > 99 ? '99+' : unreadMessageCount}</span>}</span><span>Conversas</span>
      </button>
      <button aria-current={activeTab === '/profile' ? 'page' : undefined} className={activeTab === '/profile' ? 'bottom-nav-active' : ''} onClick={() => onNavigate('/profile')} type="button">
        <UserRound size={19} /><span>Você</span>
      </button>
    </nav>
  )
}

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

function ProfileScreen({
  profile,
  userId,
  isAdmin,
  onHome,
  onAdmin,
  onProfileChange,
  onNotificationRead,
}: {
  profile: Profile
  userId: string
  isAdmin: boolean
  onHome: () => void
  onAdmin: () => void
  onProfileChange: (profile: Profile) => void
  onNotificationRead: () => void
}) {
  const [pendingRequest, setPendingRequest] = useState(false)
  const [checkingRequest, setCheckingRequest] = useState(true)
  const [fullName, setFullName] = useState('')
  const [reason, setReason] = useState('')
  const [proofUrl, setProofUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [supportTickets, setSupportTickets] = useState<SupportTicket[]>([])
  const [supportSubject, setSupportSubject] = useState('')
  const [supportMessage, setSupportMessage] = useState('')
  const [supportBusy, setSupportBusy] = useState(false)
  const [supportError, setSupportError] = useState('')
  const [notifications, setNotifications] = useState<UserNotification[]>([])
  const [readNotificationIds, setReadNotificationIds] = useState<Set<string>>(new Set())
  const [notificationError, setNotificationError] = useState('')
  const avatarInput = useRef<HTMLInputElement>(null)

  const loadSupportTickets = useCallback(async () => {
    if (!supabase) return
    const { data, error: loadError } = await supabase
      .from('support_tickets')
      .select('id,user_id,subject,message,status,admin_reply,created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
    if (loadError) setSupportError(loadError.message)
    else setSupportTickets((data ?? []) as SupportTicket[])
  }, [userId])

  const loadNotifications = useCallback(async () => {
    if (!supabase) return
    const { data, error: loadError } = await supabase
      .from('notifications')
      .select('id,user_id,title,message,created_at')
      .or(`user_id.eq.${userId},user_id.is.null`)
      .order('created_at', { ascending: false })
    if (loadError) {
      setNotificationError(loadError.message)
      return
    }
    const rows = (data ?? []) as UserNotification[]
    setNotifications(rows)
    if (!rows.length) {
      setReadNotificationIds(new Set())
      setNotificationError('')
      return
    }
    const { data: reads, error: readsError } = await supabase
      .from('notification_reads')
      .select('notification_id')
      .eq('user_id', userId)
      .in('notification_id', rows.map((notification) => notification.id))
    if (readsError) setNotificationError(readsError.message)
    else {
      setReadNotificationIds(new Set((reads ?? []).map((read) => read.notification_id)))
      setNotificationError('')
    }
  }, [userId])

  useEffect(() => {
    if (!supabase) return
    let current = true
    supabase
      .from('verification_requests')
      .select('id')
      .eq('user_id', userId)
      .eq('status', 'pending')
      .maybeSingle()
      .then(({ data, error: requestError }) => {
        if (!current) return
        if (requestError) setError(requestError.message)
        else setPendingRequest(Boolean(data))
        setCheckingRequest(false)
      })
    return () => { current = false }
  }, [userId])

  useEffect(() => {
    if (!supabase) return
    void loadSupportTickets()
    void loadNotifications()
    const client = supabase
    const channel = client
      .channel(`profile-updates-${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'support_tickets', filter: `user_id=eq.${userId}` }, () => {
        void loadSupportTickets()
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications' }, () => {
        void loadNotifications()
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notification_reads', filter: `user_id=eq.${userId}` }, () => {
        void loadNotifications()
      })
      .subscribe()
    return () => { void client.removeChannel(channel) }
  }, [userId, loadSupportTickets, loadNotifications])

  useEffect(() => {
    if (window.location.hash === '#notifications') {
      document.getElementById('notifications')?.scrollIntoView({ behavior: 'smooth' })
    }
  }, [])

  async function uploadAvatar(file: File) {
    if (!supabase) return
    setError('')
    setNotice('')
    if (!file.type.startsWith('image/')) {
      setError('Escolha um arquivo de imagem.')
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('A foto deve ter no máximo 5 MB.')
      return
    }
    const extensions: Record<string, string> = {
      'image/jpeg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
      'image/gif': 'gif',
    }
    const extension = extensions[file.type]
    if (!extension) {
      setError('Formato não aceito. Use JPEG, PNG, WebP ou GIF.')
      return
    }
    setBusy(true)
    const path = `${userId}/${crypto.randomUUID()}.${extension}`
    try {
      const { error: uploadError } = await supabase.storage
        .from('avatars')
        .upload(path, file, { cacheControl: '3600', contentType: file.type, upsert: false })
      if (uploadError) throw uploadError

      const avatarUrl = supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl
      const { error: updateError } = await supabase
        .from('profiles')
        .update({ avatar_url: avatarUrl })
        .eq('id', userId)
      if (updateError) {
        const { error: cleanupError } = await supabase.storage.from('avatars').remove([path])
        if (cleanupError) {
          throw new Error(`${updateError.message} A foto enviada não pôde ser removida: ${cleanupError.message}`)
        }
        throw updateError
      }
      onProfileChange({ ...profile, avatar_url: avatarUrl })
      setNotice('Foto de perfil atualizada.')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Não foi possível atualizar a foto.')
    } finally {
      setBusy(false)
    }
  }

  async function submitVerificationRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const { error: insertError } = await supabase.from('verification_requests').insert({
        user_id: userId,
        full_name: fullName.trim(),
        reason: reason.trim(),
        proof_url: proofUrl.trim(),
        status: 'pending',
      })
      if (insertError) throw insertError
      setPendingRequest(true)
      setNotice('Solicitação enviada para análise da equipe.')
      setFullName('')
      setReason('')
      setProofUrl('')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Não foi possível enviar a solicitação.')
    } finally {
      setBusy(false)
    }
  }

  async function submitSupportTicket(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase) return
    setSupportBusy(true)
    setSupportError('')
    try {
      const { error: insertError } = await supabase.from('support_tickets').insert({
        user_id: userId,
        subject: supportSubject.trim(),
        message: supportMessage.trim(),
        status: 'open',
      })
      if (insertError) throw insertError
      setSupportSubject('')
      setSupportMessage('')
      await loadSupportTickets()
    } catch (caught) {
      setSupportError(caught instanceof Error ? caught.message : 'Não foi possível enviar o chamado.')
    } finally {
      setSupportBusy(false)
    }
  }

  async function markNotificationRead(notificationId: string) {
    if (!supabase) return
    const { error: insertError } = await supabase.from('notification_reads').upsert(
      { notification_id: notificationId, user_id: userId },
      { onConflict: 'notification_id,user_id', ignoreDuplicates: true },
    )
    if (insertError) setNotificationError(insertError.message)
    else {
      setReadNotificationIds((current) => new Set(current).add(notificationId))
      onNotificationRead()
    }
  }

  return (
    <main className="app-page">
      <header className="app-page-header">
        <button className="text-action page-back" onClick={onHome}><ArrowLeft size={16} /> Voltar às conversas</button>
        {isAdmin && <button className="primary-button compact-button" onClick={onAdmin}><ShieldCheck size={16} /> Painel da Equipe</button>}
      </header>
      <section className="settings-card">
        <span className="eyebrow">SUA CONTA</span>
        <h1>Perfil</h1>
        <div className="profile-editor">
          <Avatar profile={profile} size="large" />
          <div className="profile-editor-copy">
            <strong>{profile.display_name}</strong>
            <span>@{profile.username}</span>
            <input
              ref={avatarInput}
              accept="image/jpeg,image/png,image/webp,image/gif"
              className="visually-hidden"
              onChange={(event) => {
                const file = event.currentTarget.files?.[0]
                if (file) void uploadAvatar(file)
                event.currentTarget.value = ''
              }}
              type="file"
            />
            <button className="text-action" disabled={busy} onClick={() => avatarInput.current?.click()} type="button">
              {busy ? <LoaderCircle className="spin" size={15} /> : <ImagePlus size={15} />} Escolher foto
            </button>
          </div>
        </div>
        <div className="verification-section">
          <span className="eyebrow">SELO DE VERIFICAÇÃO</span>
          {profile.is_verified ? (
            <p className="verification-status"><BadgeCheck size={19} /> Conta Verificada pela Equipe</p>
          ) : checkingRequest ? (
            <p className="verification-status"><LoaderCircle className="spin" size={17} /> Consultando solicitação...</p>
          ) : pendingRequest ? (
            <p className="verification-status">Solicitação em análise pela equipe</p>
          ) : (
            <>
              <p className="settings-help">Envie suas informações para solicitar a verificação da conta.</p>
              <form className="settings-form" onSubmit={(event) => void submitVerificationRequest(event)}>
                <label className="field-label">
                  Nome completo / Empresa
                  <input maxLength={120} onChange={(event) => setFullName(event.target.value)} required value={fullName} />
                </label>
                <label className="field-label">
                  Motivo do pedido
                  <textarea maxLength={2000} onChange={(event) => setReason(event.target.value)} required rows={4} value={reason} />
                </label>
                <label className="field-label">
                  Link ou documento de comprovação
                  <input
                    maxLength={2048}
                    onChange={(event) => setProofUrl(event.target.value)}
                    placeholder="https://..."
                    required
                    type="url"
                    value={proofUrl}
                  />
                </label>
                <button className="primary-button compact-button" disabled={busy} type="submit">
                  {busy ? <LoaderCircle className="spin" size={16} /> : <BadgeCheck size={16} />} Solicitar verificação
                </button>
              </form>
            </>
          )}
        </div>
        <section className="profile-extra-section">
          <span className="eyebrow">SUPORTE / AJUDA</span>
          <h2><Headphones size={18} /> Fale com a equipe</h2>
          <p className="settings-help">Envie sua dúvida ou solicitação. A equipe responderá por aqui.</p>
          <form className="settings-form" onSubmit={(event) => void submitSupportTicket(event)}>
            <label className="field-label">
              Assunto
              <input maxLength={120} onChange={(event) => setSupportSubject(event.target.value)} required value={supportSubject} />
            </label>
            <label className="field-label">
              Mensagem
              <textarea maxLength={5000} onChange={(event) => setSupportMessage(event.target.value)} required rows={4} value={supportMessage} />
            </label>
            <button className="primary-button compact-button" disabled={supportBusy} type="submit">
              {supportBusy ? <LoaderCircle className="spin" size={16} /> : <Send size={15} />} Enviar chamado
            </button>
          </form>
          {supportError && <p className="form-message form-error" role="alert">{supportError}</p>}
          <div className="support-ticket-list">
            {supportTickets.map((ticket) => (
              <article className="support-ticket" key={ticket.id}>
                <div className="support-ticket-heading">
                  <strong>{ticket.subject}</strong>
                  <span className={`request-status ${ticket.status === 'answered' ? 'request-approved' : ''}`}>
                    {ticket.status === 'answered' ? 'Respondido' : 'Aberto'}
                  </span>
                </div>
                <p>{ticket.message}</p>
                {ticket.admin_reply && <div className="support-reply"><strong>Resposta da equipe</strong><p>{ticket.admin_reply}</p></div>}
              </article>
            ))}
            {!supportTickets.length && <p className="empty-hint">Você ainda não enviou chamados.</p>}
          </div>
        </section>
        <section className="profile-extra-section" id="notifications">
          <span className="eyebrow">NOTIFICAÇÕES</span>
          <h2><Bell size={18} /> Avisos para você</h2>
          {notificationError && <p className="form-message form-error" role="alert">{notificationError}</p>}
          <div className="notification-list">
            {notifications.map((notification) => {
              const isRead = readNotificationIds.has(notification.id)
              return (
                <article className={`notification-card ${isRead ? 'notification-read' : ''}`} key={notification.id}>
                  <div className="notification-heading">
                    <strong>{notification.title}</strong>
                    <time>{new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(notification.created_at))}</time>
                  </div>
                  <p>{notification.message}</p>
                  {!isRead && <button className="text-action" onClick={() => void markNotificationRead(notification.id)} type="button">Marcar como lida</button>}
                </article>
              )
            })}
            {!notifications.length && <p className="empty-hint">Você não tem notificações.</p>}
          </div>
        </section>
        {error && <p className="form-message form-error" role="alert">{error}</p>}
        {notice && <p className="form-message form-notice" role="status">{notice}</p>}
      </section>
    </main>
  )
}

function AdminScreen({ onHome }: { onHome: () => void }) {
  const [requests, setRequests] = useState<VerificationRequest[]>([])
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [tab, setTab] = useState<'verification' | 'support' | 'notifications'>('verification')
  const [tickets, setTickets] = useState<SupportTicket[]>([])
  const [loadingTickets, setLoadingTickets] = useState(false)
  const [ticketReplies, setTicketReplies] = useState<Record<string, string>>({})
  const [notificationTitle, setNotificationTitle] = useState('')
  const [notificationMessage, setNotificationMessage] = useState('')
  const [notificationAudience, setNotificationAudience] = useState<'all' | 'user'>('all')
  const [notificationUsername, setNotificationUsername] = useState('')
  const [notificationBusy, setNotificationBusy] = useState(false)
  const [notice, setNotice] = useState('')

  const loadRequests = useCallback(async () => {
    if (!supabase) return
    setLoading(true)
    const { data, error: loadError } = await supabase
      .from('verification_requests')
      .select('id,user_id,full_name,reason,proof_url,status,created_at,profiles(username,avatar_url)')
      .order('created_at', { ascending: false })
    if (loadError) setError(loadError.message)
    else {
      setError('')
      setRequests((data ?? []) as VerificationRequest[])
    }
    setLoading(false)
  }, [])

  const loadTickets = useCallback(async () => {
    if (!supabase) return
    setLoadingTickets(true)
    const { data, error: loadError } = await supabase
      .from('support_tickets')
      .select('id,user_id,subject,message,status,admin_reply,created_at,profiles(username)')
      .order('created_at', { ascending: false })
    if (loadError) setError(loadError.message)
    else setTickets((data ?? []) as SupportTicket[])
    setLoadingTickets(false)
  }, [])

  useEffect(() => { void loadRequests() }, [loadRequests])
  useEffect(() => {
    if (tab === 'support') void loadTickets()
  }, [tab, loadTickets])

  async function reviewRequest(request: VerificationRequest, approve: boolean) {
    if (!supabase) return
    setBusyId(request.id)
    setError('')
    const result = approve
      ? await supabase.rpc('approve_verification_request', { req_id: request.id })
      : await supabase.rpc('reject_verification_request', { req_id: request.id })
    if (result.error) setError(result.error.message)
    else await loadRequests()
    setBusyId(null)
  }

  async function answerTicket(ticket: SupportTicket) {
    if (!supabase) return
    const reply = ticketReplies[ticket.id]?.trim()
    if (!reply) {
      setError('Escreva uma resposta antes de enviar.')
      return
    }
    setBusyId(ticket.id)
    setError('')
    const { error: updateError } = await supabase
      .from('support_tickets')
      .update({ admin_reply: reply, status: 'answered' })
      .eq('id', ticket.id)
    if (updateError) setError(updateError.message)
    else {
      setTicketReplies((current) => ({ ...current, [ticket.id]: '' }))
      await loadTickets()
    }
    setBusyId(null)
  }

  async function sendNotification(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase) return
    setNotificationBusy(true)
    setError('')
    setNotice('')
    try {
      let targetUserId: string | null = null
      if (notificationAudience === 'user') {
        const username = notificationUsername.trim().replace(/^@/, '').toLowerCase()
        const { data: target, error: targetError } = await supabase
          .from('profiles')
          .select('id')
          .eq('username', username)
          .maybeSingle()
        if (targetError) throw targetError
        if (!target) throw new Error('Não encontramos esse usuário.')
        targetUserId = target.id
      }
      const { error: insertError } = await supabase.from('notifications').insert({
        user_id: targetUserId,
        title: notificationTitle.trim(),
        message: notificationMessage.trim(),
      })
      if (insertError) throw insertError
      setNotificationTitle('')
      setNotificationMessage('')
      setNotificationUsername('')
      setNotice('Notificação enviada.')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Não foi possível enviar a notificação.')
    } finally {
      setNotificationBusy(false)
    }
  }

  return (
    <main className="app-page admin-page">
      <header className="app-page-header">
        <button className="text-action page-back" onClick={onHome}><ArrowLeft size={16} /> Voltar às conversas</button>
      </header>
      <section className="settings-card admin-card">
        <span className="eyebrow">GRANCHAT · EQUIPE</span>
        <h1>Painel da Equipe</h1>
        <div aria-label="Abas do painel" className="admin-tabs" role="tablist">
          <button aria-selected={tab === 'verification'} className={tab === 'verification' ? 'admin-tab active' : 'admin-tab'} onClick={() => setTab('verification')} role="tab" type="button">Verificação</button>
          <button aria-selected={tab === 'support'} className={tab === 'support' ? 'admin-tab active' : 'admin-tab'} onClick={() => setTab('support')} role="tab" type="button">Suporte</button>
          <button aria-selected={tab === 'notifications'} className={tab === 'notifications' ? 'admin-tab active' : 'admin-tab'} onClick={() => setTab('notifications')} role="tab" type="button">Enviar Notificação</button>
        </div>
        {error && <p className="form-message form-error" role="alert">{error}</p>}
        {tab === 'verification' && (loading ? (
          <div className="list-state"><LoaderCircle className="spin" size={19} />Carregando solicitações...</div>
        ) : requests.length ? (
          <div className="request-list">
            {requests.map((request) => {
              const requester = Array.isArray(request.profiles) ? request.profiles[0] : request.profiles
              return (
                <article className="request-card" key={request.id}>
                  <div className="request-user">
                    {requester && <Avatar profile={{ username: requester.username, display_name: requester.username, avatar_url: requester.avatar_url }} size="small" />}
                    <strong>@{requester?.username ?? 'usuário indisponível'}</strong>
                    <span className={`request-status request-${request.status}`}>{request.status}</span>
                  </div>
                  <dl className="request-details">
                    <div><dt>Nome completo / Empresa</dt><dd>{request.full_name}</dd></div>
                    <div><dt>Motivo</dt><dd>{request.reason}</dd></div>
                    <div><dt>Comprovação</dt><dd><a href={request.proof_url} rel="noreferrer" target="_blank">{request.proof_url}</a></dd></div>
                    <div><dt>Data</dt><dd>{new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(request.created_at))}</dd></div>
                  </dl>
                  {request.status === 'pending' && (
                    <div className="request-actions">
                      <button className="primary-button compact-button" disabled={busyId !== null} onClick={() => void reviewRequest(request, true)}>
                        {busyId === request.id ? <LoaderCircle className="spin" size={15} /> : <Check size={15} />} Aprovar
                      </button>
                      <button className="secondary-button compact-button" disabled={busyId !== null} onClick={() => void reviewRequest(request, false)}>
                        Recusar
                      </button>
                    </div>
                  )}
                </article>
              )
            })}
          </div>
        ) : (
          <div className="search-prompt"><strong>Nenhuma solicitação encontrada</strong></div>
        ))}
        {tab === 'support' && (loadingTickets ? (
          <div className="list-state"><LoaderCircle className="spin" size={19} />Carregando chamados...</div>
        ) : tickets.length ? (
          <div className="request-list">
            {tickets.map((ticket) => {
              const requester = Array.isArray(ticket.profiles) ? ticket.profiles[0] : ticket.profiles
              return (
                <article className="request-card" key={ticket.id}>
                  <div className="request-user">
                    <strong>@{requester?.username ?? 'usuário indisponível'}</strong>
                    <span className={`request-status ${ticket.status === 'answered' ? 'request-approved' : ''}`}>{ticket.status === 'answered' ? 'Respondido' : 'Aberto'}</span>
                  </div>
                  <dl className="request-details">
                    <div><dt>Assunto</dt><dd>{ticket.subject}</dd></div>
                    <div><dt>Mensagem</dt><dd>{ticket.message}</dd></div>
                    <div><dt>Data</dt><dd>{new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(ticket.created_at))}</dd></div>
                    {ticket.admin_reply && <div><dt>Resposta enviada</dt><dd>{ticket.admin_reply}</dd></div>}
                  </dl>
                  {ticket.status === 'open' && (
                    <form className="settings-form" onSubmit={(event) => { event.preventDefault(); void answerTicket(ticket) }}>
                      <label className="field-label">
                        Resposta
                        <textarea maxLength={5000} onChange={(event) => setTicketReplies((current) => ({ ...current, [ticket.id]: event.target.value }))} required rows={3} value={ticketReplies[ticket.id] ?? ''} />
                      </label>
                      <button className="primary-button compact-button" disabled={busyId !== null} type="submit">
                        {busyId === ticket.id ? <LoaderCircle className="spin" size={15} /> : <Send size={15} />} Responder
                      </button>
                    </form>
                  )}
                </article>
              )
            })}
          </div>
        ) : (
          <div className="search-prompt"><strong>Nenhum chamado encontrado</strong></div>
        ))}
        {tab === 'notifications' && (
          <form className="settings-form admin-notification-form" onSubmit={(event) => void sendNotification(event)}>
            <p className="settings-help">Envie um aviso para todos ou para um usuário específico.</p>
            <label className="field-label">
              Destinatário
              <select onChange={(event) => setNotificationAudience(event.target.value as 'all' | 'user')} value={notificationAudience}>
                <option value="all">Todos os usuários</option>
                <option value="user">@usuario específico</option>
              </select>
            </label>
            {notificationAudience === 'user' && (
              <label className="field-label">
                Usuário
                <input autoCapitalize="none" maxLength={25} onChange={(event) => setNotificationUsername(event.target.value)} placeholder="@usuario" required value={notificationUsername} />
              </label>
            )}
            <label className="field-label">
              Título
              <input maxLength={120} onChange={(event) => setNotificationTitle(event.target.value)} required value={notificationTitle} />
            </label>
            <label className="field-label">
              Mensagem
              <textarea maxLength={2000} onChange={(event) => setNotificationMessage(event.target.value)} required rows={5} value={notificationMessage} />
            </label>
            {notice && <p className="form-message form-notice" role="status">{notice}</p>}
            <button className="primary-button compact-button" disabled={notificationBusy} type="submit">
              {notificationBusy ? <LoaderCircle className="spin" size={16} /> : <Send size={15} />} Enviar notificação
            </button>
          </form>
        )}
      </section>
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
  const [recordingAudio, setRecordingAudio] = useState(false)
  const [recordingSeconds, setRecordingSeconds] = useState(0)
  const [route, setRoute] = useState(window.location.pathname)
  const [profileRecord, setProfileRecord] = useState<Profile | null>(null)
  const [profileLoadedUserId, setProfileLoadedUserId] = useState<string | null>(null)
  const [unreadNotificationCount, setUnreadNotificationCount] = useState(0)
  const [unreadMessageCount, setUnreadMessageCount] = useState(0)
  const endOfMessages = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const recordingStreamRef = useRef<MediaStream | null>(null)
  const recordingChunksRef = useRef<Blob[]>([])
  const recordingTimerRef = useRef<number | null>(null)
  const recordingStartedAtRef = useRef(0)
  const sendRecordingRef = useRef(false)
  const user = session?.user

  useEffect(() => () => {
    if (recordingTimerRef.current !== null) window.clearInterval(recordingTimerRef.current)
    sendRecordingRef.current = false
    if (recorderRef.current && recorderRef.current.state !== 'inactive') recorderRef.current.stop()
    recordingStreamRef.current?.getTracks().forEach((track) => track.stop())
  }, [])

  const fallbackProfile: Profile = {
    id: user?.id ?? '',
    username: (user?.user_metadata.username as string | undefined) ?? user?.email?.split('@')[0] ?? 'voce',
    display_name: (user?.user_metadata.display_name as string | undefined) ?? user?.email?.split('@')[0] ?? 'Você',
    avatar_url: null,
    is_verified: false,
  }
  const ownProfile = profileRecord && profileRecord.id === user?.id ? profileRecord : fallbackProfile
  const isAdmin = (profileRecord?.id === user?.id && profileRecord?.username.toLowerCase() === 'danzinho')
    || user?.email?.toLowerCase() === 'danzinho@granchat.app'

  function navigate(path: string) {
    window.history.pushState({}, '', path)
    setRoute(window.location.pathname)
  }

  function navigateMainTab(path: string) {
    setMobileChatOpen(false)
    navigate(path)
  }

  useEffect(() => {
    const onPopState = () => setRoute(window.location.pathname)
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  useEffect(() => {
    if (!user || !supabase) {
      setProfileRecord(null)
      setProfileLoadedUserId(null)
      setUnreadNotificationCount(0)
      return
    }
    let current = true
    setProfileLoadedUserId(null)
    supabase
      .from('profiles')
      .select('id,username,display_name,avatar_url,is_verified')
      .eq('id', user.id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!current) return
        if (error) setPageError(error.message)
        else if (data) setProfileRecord(data as Profile)
        setProfileLoadedUserId(user.id)
      })
    return () => { current = false }
  }, [user?.id])

  useEffect(() => {
    if (!supabase || !user) {
      setUnreadNotificationCount(0)
      return
    }
    const client = supabase
    let current = true
    const loadUnreadCount = async () => {
      const { data: rows, error: notificationsError } = await client
        .from('notifications')
        .select('id')
        .or(`user_id.eq.${user.id},user_id.is.null`)
      if (notificationsError) {
        if (current) setPageError(notificationsError.message)
        return
      }
      if (!rows?.length) {
        if (current) setUnreadNotificationCount(0)
        return
      }
      const { data: reads, error: readsError } = await client
        .from('notification_reads')
        .select('notification_id')
        .eq('user_id', user.id)
        .in('notification_id', rows.map((notification) => notification.id))
      if (readsError) {
        if (current) setPageError(readsError.message)
        return
      }
      if (current) setUnreadNotificationCount(rows.length - (reads?.length ?? 0))
    }
    void loadUnreadCount()
    const channel = client
      .channel(`notification-count-${user.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications' }, () => { void loadUnreadCount() })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notification_reads', filter: `user_id=eq.${user.id}` }, () => { void loadUnreadCount() })
      .subscribe()
    return () => {
      current = false
      void client.removeChannel(channel)
    }
  }, [user?.id])

  const loadUnreadMessageCount = useCallback(async () => {
    if (!supabase || !user) {
      setUnreadMessageCount(0)
      return
    }
    const { data, error } = await supabase.rpc('get_unread_message_count')
    if (error) setPageError(error.message)
    else setUnreadMessageCount(data ?? 0)
  }, [user?.id])

  useEffect(() => {
    if (!user || !supabase) {
      setUnreadMessageCount(0)
      return
    }
    void loadUnreadMessageCount()
    const client = supabase
    const channel = client
      .channel(`unread-message-count-${user.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, () => { void loadUnreadMessageCount() })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'conversation_reads', filter: `user_id=eq.${user.id}` }, () => { void loadUnreadMessageCount() })
      .subscribe()
    return () => { void client.removeChannel(channel) }
  }, [user?.id, loadUnreadMessageCount])

  useEffect(() => {
    if (checkingSession || route !== '/admin') return
    if (!user || (profileLoadedUserId === user.id && !isAdmin)) {
      window.history.replaceState({}, '', '/')
      setRoute('/')
    }
  }, [checkingSession, route, user, profileLoadedUserId, isAdmin])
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
        ? await supabase.from('profiles').select('id,username,display_name,avatar_url,is_verified').in('id', contactIds)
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
      .select('id,conversation_id,sender_id,body,created_at,media_path,media_type,media_name,media_url')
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
    if (!supabase || !user || !activeConversation || loadingMessages) return
    supabase
      .from('conversation_reads')
      .upsert({
        conversation_id: activeConversation.id,
        user_id: user.id,
        last_read_at: new Date().toISOString(),
      }, { onConflict: 'conversation_id,user_id' })
      .then(({ error }) => {
        if (error) setPageError(error.message)
        else void loadUnreadMessageCount()
      })
  }, [activeConversation?.id, loadingMessages, messages.length, user?.id, loadUnreadMessageCount])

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
        .select('id,username,display_name,avatar_url,is_verified')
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
      .select('id,conversation_id,sender_id,body,created_at,media_path,media_type,media_name,media_url')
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
        .select('id,conversation_id,sender_id,body,created_at,media_path,media_type,media_name,media_url')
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

  async function uploadAudio(blob: Blob, mimeType: string) {
    if (!supabase || !user || !activeConversation) return
    if (blob.size > 100 * 1024 * 1024) {
      setPageError('O áudio deve ter no máximo 100 MB.')
      return
    }

    const normalizedMimeType = mimeType.split(';', 1)[0].trim().toLowerCase()
    const extensions: Record<string, string> = {
      'audio/mp4': 'm4a',
      'audio/x-m4a': 'm4a',
      'audio/aac': 'aac',
      'audio/webm': 'webm',
      'audio/ogg': 'ogg',
      'audio/mpeg': 'mp3',
    }
    const extension = extensions[normalizedMimeType]
    if (!extension) {
      setPageError(`Formato de áudio não aceito: ${mimeType}`)
      return
    }

    setUploadingMedia(true)
    setPageError('')
    const objectPath = `${activeConversation.id}/${user.id}/${crypto.randomUUID()}.${extension}`
    try {
      const { error: uploadError } = await supabase.storage
        .from('chat-media')
        .upload(objectPath, blob, { cacheControl: '3600', contentType: normalizedMimeType, upsert: false })
      if (uploadError) throw uploadError

      const mediaUrl = supabase.storage.from('chat-media').getPublicUrl(objectPath).data.publicUrl
      const { data, error } = await supabase
        .from('messages')
        .insert({
          conversation_id: activeConversation.id,
          sender_id: user.id,
          body: '',
          media_path: objectPath,
          media_type: 'audio',
          media_name: `Mensagem de áudio.${extension}`,
          media_url: mediaUrl,
        })
        .select('id,conversation_id,sender_id,body,created_at,media_path,media_type,media_name,media_url')
        .single()
      if (error) {
        const { error: cleanupError } = await supabase.storage.from('chat-media').remove([objectPath])
        if (cleanupError) {
          throw new Error(`${error.message} O áudio enviado não pôde ser removido: ${cleanupError.message}`)
        }
        throw error
      }
      setMessages((current) => current.some((message) => message.id === data.id) ? current : [...current, data as Message])
      void loadConversations()
    } catch (caught) {
      setPageError(caught instanceof Error ? caught.message : 'Não foi possível enviar o áudio.')
    } finally {
      setUploadingMedia(false)
    }
  }

  async function startAudioRecording() {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setPageError('Este navegador não oferece suporte à gravação de áudio.')
      return
    }

    setPageError('')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      recordingStreamRef.current = stream
      const supportedTypes = typeof MediaRecorder.isTypeSupported === 'function'
        ? ['audio/mp4', 'audio/webm'].filter((type) => MediaRecorder.isTypeSupported(type))
        : []
      const mimeType = supportedTypes[0]
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream)
      recorderRef.current = recorder
      recordingChunksRef.current = []
      sendRecordingRef.current = false
      recorder.ondataavailable = (event) => {
        if (event.data.size) recordingChunksRef.current.push(event.data)
      }
      recorder.onstop = () => {
        const blobType = recorder.mimeType || recordingChunksRef.current[0]?.type || 'audio/webm'
        const blob = new Blob(recordingChunksRef.current, { type: blobType })
        const shouldSend = sendRecordingRef.current
        recordingChunksRef.current = []
        recorderRef.current = null
        recordingStreamRef.current?.getTracks().forEach((track) => track.stop())
        recordingStreamRef.current = null
        if (recordingTimerRef.current !== null) window.clearInterval(recordingTimerRef.current)
        recordingTimerRef.current = null
        setRecordingAudio(false)
        setRecordingSeconds(0)
        if (shouldSend && blob.size) void uploadAudio(blob, blobType)
      }
      recorder.start()
      recordingStartedAtRef.current = Date.now()
      setRecordingSeconds(0)
      setRecordingAudio(true)
      recordingTimerRef.current = window.setInterval(() => {
        setRecordingSeconds(Math.floor((Date.now() - recordingStartedAtRef.current) / 1000))
      }, 250)
    } catch (caught) {
      recordingStreamRef.current?.getTracks().forEach((track) => track.stop())
      recordingStreamRef.current = null
      recorderRef.current = null
      setRecordingAudio(false)
      setPageError(caught instanceof Error ? caught.message : 'Não foi possível iniciar a gravação.')
    }
  }

  function finishAudioRecording(send: boolean) {
    const recorder = recorderRef.current
    if (!recorder) return
    sendRecordingRef.current = send
    if (recorder.state === 'inactive') return
    recorder.stop()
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

  if (route === '/profile') {
    return (
      <>
        <ProfileScreen
          isAdmin={isAdmin}
          onAdmin={() => navigate('/admin')}
          onHome={() => navigate('/')}
          onNotificationRead={() => setUnreadNotificationCount((count) => Math.max(0, count - 1))}
          onProfileChange={setProfileRecord}
          profile={ownProfile}
          userId={user?.id ?? ''}
        />
        <BottomNavigation onNavigate={navigateMainTab} route={route} unreadMessageCount={unreadMessageCount} />
      </>
    )
  }
  if (route === '/channels') {
    return (
      <>
        <ChannelsScreen userId={user?.id ?? ''} />
        <BottomNavigation onNavigate={navigateMainTab} route={route} unreadMessageCount={unreadMessageCount} />
      </>
    )
  }
  if (route === '/admin') {
    if (!isAdmin || !user) return <main className="loading-screen"><LoaderCircle className="spin" size={24} /></main>
    return <AdminScreen onHome={() => navigate('/')} />
  }

  return (
    <>
    <main className="workspace">
      <section className={`conversation-panel ${mobileChatOpen ? 'mobile-hidden' : ''}`}>
        <header className="list-header">
          <div className="list-brand">
            <div className="brand-mark brand-mark-small"><MessageCircle size={18} strokeWidth={2.5} /></div>
            <span>gran<span className="brand-light">chat</span></span>
          </div>
          <div className="header-actions">
            {isAdmin && <button className="header-text-button" onClick={() => navigate('/admin')}><ShieldCheck size={16} /> Painel da Equipe</button>}
            <button aria-label={`Notificações: ${unreadNotificationCount} não lidas`} className="icon-button notification-bell" onClick={() => navigate('/profile#notifications')} title="Notificações" type="button">
              <Bell size={18} />
              {unreadNotificationCount > 0 && <span className="notification-badge">{unreadNotificationCount > 99 ? '99+' : unreadNotificationCount}</span>}
            </button>
            <button aria-label="Meu perfil" className="icon-button" onClick={() => navigate('/profile')} title="Meu perfil" type="button"><UserRound size={18} /></button>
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
                  <strong><span>{conversation.contact.display_name}</span>{conversation.contact.is_verified && <BadgeCheck aria-label="Conta verificada" className="verified-badge" size={15} />}</strong>
                  {conversation.contact.is_verified && <BadgeCheck aria-label="Conta verificada" className="verified-badge" size={15} />}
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
        <button className="user-footer profile-footer" onClick={() => navigate('/profile')} type="button">
          <Avatar profile={ownProfile} size="small" />
          <div className="user-footer-copy">
            <strong>{ownProfile.display_name}</strong>
            <span>@{ownProfile.username}</span>
          </div>
          <span className="online-indicator" title="Conectado" />
        </button>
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
                <strong><span>{activeConversation.contact.display_name}</span>{activeConversation.contact.is_verified && <BadgeCheck aria-label="Conta verificada" className="verified-badge" size={15} />}</strong>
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
                    const mediaUrl = message.media_url || getMediaUrl(message.media_path)
                    const isAudio = message.media_type === 'audio'
                      || message.media_type?.startsWith('audio/')
                      || (!message.media_type && /\.(mp4|m4a|aac|webm|ogg|mp3)(?:$|[?#])/i.test(mediaUrl))
                    return (
                      <div className={`message-line ${mine ? 'message-own' : 'message-incoming'} ${showSender ? 'message-first' : ''}`} key={message.id}>
                        {!mine && showSender && <Avatar profile={activeConversation.contact} size="small" />}
                        <div className="message-content">
                          {!mine && showSender && <span className="message-sender">{activeConversation.contact.display_name}</span>}
                          <div className={`message-bubble ${message.media_path || message.media_url ? 'message-with-media' : ''}`}>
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
                            {mediaUrl && isAudio && (
                              <audio
                                aria-label="Mensagem de áudio"
                                className="message-media-audio"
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
              <div className={`composer-box ${recordingAudio ? 'composer-box-recording' : ''}`}>
                {recordingAudio ? (
                  <div className="recording-controls">
                    <div className="recording-indicator">
                      <span className="recording-dot" />
                      Gravando {Math.floor(recordingSeconds / 60)}:{String(recordingSeconds % 60).padStart(2, '0')}
                    </div>
                    <button
                      aria-label="Cancelar gravação"
                      className="recording-action recording-cancel"
                      onClick={() => finishAudioRecording(false)}
                      type="button"
                    >
                      <Trash2 size={18} />
                    </button>
                    <button
                      aria-label="Enviar áudio"
                      className="recording-action recording-send"
                      onClick={() => finishAudioRecording(true)}
                      type="button"
                    >
                      <Check size={18} />
                    </button>
                  </div>
                ) : (
                  <>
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
                    {messageText.trim() ? (
                      <button aria-label="Enviar mensagem" className="send-button" type="submit"><Send size={17} /></button>
                    ) : (
                      <button
                        aria-label="Gravar áudio"
                        className="send-button microphone-button"
                        disabled={uploadingMedia}
                        onClick={() => void startAudioRecording()}
                        title="Gravar áudio"
                        type="button"
                      >
                        <Mic size={17} />
                      </button>
                    )}
                  </>
                )}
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
                  <span className="profile-result-copy"><strong><span>{profile.display_name}</span>{profile.is_verified && <BadgeCheck aria-label="Conta verificada" className="verified-badge" size={15} />}</strong><span>@{profile.username}</span></span>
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
            is_verified: false,
          }}
          remoteStream={call.remoteStream}
          status={call.status}
        />
      )}
    </main>
    <BottomNavigation onNavigate={navigateMainTab} route={route} unreadMessageCount={unreadMessageCount} />
    </>
  )
}

export default App
