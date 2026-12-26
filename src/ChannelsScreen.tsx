import { FormEvent, useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowUpRight,
  ImagePlus,
  LoaderCircle,
  Link2,
  Plus,
  Radio,
  Search,
  Send,
  X,
} from 'lucide-react'
import { supabase } from './lib/supabase'

type Channel = {
  id: string
  owner_id: string
  name: string
  description: string
  avatar_url: string | null
  created_at: string
  last_post?: Pick<ChannelPost, 'body' | 'post_type' | 'created_at'>
}

type ChannelPost = {
  id: string
  channel_id: string
  user_id: string
  post_type: 'text' | 'link' | 'image' | 'video' | 'audio'
  body: string
  link_url: string | null
  media_path: string | null
  created_at: string
}

function publicMediaUrl(path: string | null) {
  if (!supabase || !path) return ''
  return supabase.storage.from('chat-media').getPublicUrl(path).data.publicUrl
}

function postTime(value: string) {
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
}

function safeExtension(file: File) {
  return file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10) || 'bin'
}

export default function ChannelsScreen({ userId }: { userId: string }) {
  const [channels, setChannels] = useState<Channel[]>([])
  const [followedIds, setFollowedIds] = useState<Set<string>>(new Set())
  const [search, setSearch] = useState('')
  const [discoverResults, setDiscoverResults] = useState<Channel[]>([])
  const [activeChannel, setActiveChannel] = useState<Channel | null>(null)
  const [posts, setPosts] = useState<ChannelPost[]>([])
  const [loadingChannels, setLoadingChannels] = useState(true)
  const [loadingPosts, setLoadingPosts] = useState(false)
  const [showCreate, setShowCreate] = useState(false)
  const [channelName, setChannelName] = useState('')
  const [channelDescription, setChannelDescription] = useState('')
  const [channelPhoto, setChannelPhoto] = useState<File | null>(null)
  const [postText, setPostText] = useState('')
  const [postFile, setPostFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const channelPhotoRef = useRef<HTMLInputElement>(null)
  const postFileRef = useRef<HTMLInputElement>(null)

  const loadChannels = useCallback(async () => {
    if (!supabase) return
    setLoadingChannels(true)
    setError('')
    const [owned, follows] = await Promise.all([
      supabase.from('channels').select('id,owner_id,name,description,avatar_url,created_at').eq('owner_id', userId).order('created_at', { ascending: false }),
      supabase.from('channel_followers').select('channel_id').eq('user_id', userId),
    ])
    if (owned.error || follows.error) {
      setError((owned.error ?? follows.error)?.message ?? 'Não foi possível carregar os canais.')
      setLoadingChannels(false)
      return
    }

    const followed = new Set((follows.data ?? []).map((row) => row.channel_id as string))
    setFollowedIds(followed)
    const followedOnly = [...followed].filter((id) => !(owned.data ?? []).some((channel) => channel.id === id))
    const followedChannels = followedOnly.length
      ? await supabase.from('channels').select('id,owner_id,name,description,avatar_url,created_at').in('id', followedOnly).order('created_at', { ascending: false })
      : { data: [], error: null }
    if (followedChannels.error) {
      setError(followedChannels.error.message)
      setLoadingChannels(false)
      return
    }
    const channelRows = [...(owned.data ?? []), ...(followedChannels.data ?? [])] as Channel[]
    const latestPosts = channelRows.length
      ? await supabase
        .from('channel_posts')
        .select('channel_id,body,post_type,created_at')
        .in('channel_id', channelRows.map((channel) => channel.id))
        .order('created_at', { ascending: false })
        .limit(2000)
      : { data: [], error: null }
    if (latestPosts.error) setError(latestPosts.error.message)
    const postByChannel = new Map<string, Pick<ChannelPost, 'body' | 'post_type' | 'created_at'>>()
    for (const post of latestPosts.data ?? []) {
      if (!postByChannel.has(post.channel_id)) postByChannel.set(post.channel_id, post)
    }
    setChannels(channelRows.map((channel) => ({ ...channel, last_post: postByChannel.get(channel.id) })))
    setLoadingChannels(false)
  }, [userId])

  useEffect(() => { void loadChannels() }, [loadChannels])

  useEffect(() => {
    if (!supabase || search.trim().length < 2) {
      setDiscoverResults([])
      return
    }
    const client = supabase
    let current = true
    const timer = window.setTimeout(async () => {
      const { data, error: searchError } = await client
        .from('channels')
        .select('id,owner_id,name,description,avatar_url,created_at')
        .ilike('name', `%${search.trim()}%`)
        .neq('owner_id', userId)
        .order('name')
        .limit(20)
      if (!current) return
      if (searchError) setError(searchError.message)
      else setDiscoverResults((data ?? []) as Channel[])
    }, 220)
    return () => {
      current = false
      window.clearTimeout(timer)
    }
  }, [search, userId])

  const activeChannelFollowing = activeChannel ? followedIds.has(activeChannel.id) : false

  useEffect(() => {
    if (!supabase || !activeChannel) {
      setPosts([])
      return
    }
    let current = true
    setLoadingPosts(true)
    const channelId = activeChannel.id
    supabase
      .from('channel_posts')
      .select('id,channel_id,user_id,post_type,body,link_url,media_path,created_at')
      .eq('channel_id', channelId)
      .order('created_at', { ascending: false })
      .then(({ data, error: loadError }) => {
        if (!current) return
        if (loadError) setError(loadError.message)
        else setPosts((data ?? []) as ChannelPost[])
        setLoadingPosts(false)
      })

    const realtime = supabase
      .channel(`channel-posts-${channelId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'channel_posts', filter: `channel_id=eq.${channelId}` }, (payload) => {
        if (payload.eventType === 'INSERT') {
          const incoming = payload.new as ChannelPost
          setPosts((currentPosts) => currentPosts.some((post) => post.id === incoming.id) ? currentPosts : [incoming, ...currentPosts])
        } else if (payload.eventType === 'DELETE') {
          setPosts((currentPosts) => currentPosts.filter((post) => post.id !== (payload.old as { id: string }).id))
        }
      })
      .subscribe()
    return () => {
      current = false
      void supabase?.removeChannel(realtime)
    }
  }, [activeChannel?.id, activeChannelFollowing])

  async function toggleFollow(channel: Channel) {
    if (!supabase || channel.owner_id === userId) return
    setBusy(true)
    setError('')
    const isFollowing = followedIds.has(channel.id)
    const result = isFollowing
      ? await supabase.from('channel_followers').delete().eq('channel_id', channel.id).eq('user_id', userId)
      : await supabase.from('channel_followers').insert({ channel_id: channel.id, user_id: userId })
    if (result.error) {
      setError(result.error.message)
    } else {
      setFollowedIds((current) => {
        const next = new Set(current)
        if (isFollowing) next.delete(channel.id)
        else next.add(channel.id)
        return next
      })
      if (isFollowing && activeChannel?.id === channel.id) setActiveChannel(null)
      void loadChannels()
    }
    setBusy(false)
  }

  async function createChannel(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase) return
    setBusy(true)
    setError('')
    let avatarUrl: string | null = null
    let uploadedPath: string | null = null
    try {
      if (channelPhoto) {
        if (!channelPhoto.type.startsWith('image/') || channelPhoto.size > 5 * 1024 * 1024) {
          throw new Error('A foto deve ser uma imagem de até 5 MB.')
        }
        uploadedPath = `${userId}/channels/${crypto.randomUUID()}.${safeExtension(channelPhoto)}`
        const { error: uploadError } = await supabase.storage.from('avatars').upload(uploadedPath, channelPhoto, {
          cacheControl: '3600',
          contentType: channelPhoto.type,
          upsert: false,
        })
        if (uploadError) throw uploadError
        avatarUrl = supabase.storage.from('avatars').getPublicUrl(uploadedPath).data.publicUrl
      }
      const { data, error: insertError } = await supabase
        .from('channels')
        .insert({ owner_id: userId, name: channelName.trim(), description: channelDescription.trim(), avatar_url: avatarUrl })
        .select('id,owner_id,name,description,avatar_url,created_at')
        .single()
      if (insertError) throw insertError
      setChannels((current) => [data as Channel, ...current])
      setActiveChannel(data as Channel)
      setChannelName('')
      setChannelDescription('')
      setChannelPhoto(null)
      setShowCreate(false)
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Não foi possível criar o canal.'
      if (uploadedPath) {
        const { error: cleanupError } = await supabase.storage.from('avatars').remove([uploadedPath])
        setError(cleanupError ? `${message} A limpeza da foto também falhou: ${cleanupError.message}` : message)
      } else {
        setError(message)
      }
    } finally {
      setBusy(false)
    }
  }

  async function publishPost(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || !activeChannel) return
    const body = postText.trim()
    if (!body && !postFile) return
    setBusy(true)
    setError('')
    let mediaPath: string | null = null
    try {
      if (postFile) {
        const validTypes = new Set([
          'image/jpeg', 'image/png', 'image/gif', 'image/webp',
          'video/mp4', 'video/webm', 'video/quicktime',
          'audio/mp4', 'audio/x-m4a', 'audio/aac', 'audio/webm', 'audio/ogg', 'audio/mpeg',
        ])
        if (!validTypes.has(postFile.type) || postFile.size > 100 * 1024 * 1024) {
          throw new Error('Use uma foto, vídeo ou áudio compatível de até 100 MB.')
        }
        mediaPath = `${activeChannel.id}/${userId}/${crypto.randomUUID()}.${safeExtension(postFile)}`
        const { error: uploadError } = await supabase.storage.from('chat-media').upload(mediaPath, postFile, {
          cacheControl: '3600',
          contentType: postFile.type,
          upsert: false,
        })
        if (uploadError) throw uploadError
      }
      const linkMatch = !postFile ? body.match(/^https?:\/\/\S+$/i) : null
      const postType = postFile
        ? postFile.type.startsWith('image/') ? 'image' : postFile.type.startsWith('video/') ? 'video' : 'audio'
        : linkMatch ? 'link' : 'text'
      const { data, error: insertError } = await supabase
        .from('channel_posts')
        .insert({
          channel_id: activeChannel.id,
          user_id: userId,
          post_type: postType,
          body,
          link_url: linkMatch?.[0] ?? null,
          media_path: mediaPath,
        })
        .select('id,channel_id,user_id,post_type,body,link_url,media_path,created_at')
        .single()
      if (insertError) throw insertError
      setPosts((current) => current.some((post) => post.id === data.id) ? current : [data as ChannelPost, ...current])
      setPostText('')
      setPostFile(null)
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Não foi possível publicar a postagem.'
      if (mediaPath) {
        const { error: cleanupError } = await supabase.storage.from('chat-media').remove([mediaPath])
        setError(cleanupError ? `${message} A limpeza da mídia também falhou: ${cleanupError.message}` : message)
      } else {
        setError(message)
      }
    } finally {
      setBusy(false)
    }
  }

  function channelAvatar(channel: Channel) {
    return channel.avatar_url
      ? <img alt="" className="channel-avatar-image" src={channel.avatar_url} />
      : <span className="channel-avatar-fallback"><Radio size={21} /></span>
  }

  function channelRow(channel: Channel, discovery = false) {
    const following = followedIds.has(channel.id)
    const latestPost = channel.last_post
    const latestPostLabel = latestPost?.body || (latestPost?.post_type === 'image' ? 'Foto' : latestPost?.post_type === 'video' ? 'Vídeo' : latestPost?.post_type === 'audio' ? 'Áudio' : '')
    return (
      <article className="channel-row" key={channel.id}>
        <button className="channel-row-main" onClick={() => setActiveChannel(channel)} type="button">
          {channelAvatar(channel)}
          <span className="channel-row-copy">
            <strong>{channel.name}</strong>
            <span>{channel.description || 'Canal do Granchat'}</span>
            {!discovery && latestPost && <span className="channel-row-latest"><span>{latestPostLabel}</span><time>{postTime(latestPost.created_at)}</time></span>}
          </span>
        </button>
        {discovery ? (
          <button className={`channel-follow-button ${following ? 'channel-following' : ''}`} disabled={busy} onClick={() => void toggleFollow(channel)} type="button">
            {following ? 'Seguindo' : 'Seguir'}
          </button>
        ) : (
          <button aria-label={`Abrir canal ${channel.name}`} className="channel-open-button" onClick={() => setActiveChannel(channel)} type="button">
            <ArrowUpRight size={17} />
          </button>
        )}
      </article>
    )
  }

  return (
    <main className="channel-page">
      <header className="channel-page-header">
        <div className="channel-brand"><span className="brand-mark"><Radio size={19} /></span><span>gran<span className="brand-light">chat</span></span></div>
        <button className="primary-button compact-button" onClick={() => setShowCreate(true)} type="button"><Plus size={16} /> Criar canal</button>
      </header>
      {error && <div className="inline-error channel-page-error" role="alert">{error}<button aria-label="Dispensar aviso" onClick={() => setError('')} type="button"><X size={15} /></button></div>}

      {activeChannel ? (
        <section className="channel-detail">
          <header className="channel-detail-header">
            <button aria-label="Voltar aos canais" className="icon-button" onClick={() => setActiveChannel(null)} type="button"><ArrowLeft size={19} /></button>
            {channelAvatar(activeChannel)}
            <div className="channel-detail-copy">
              <span className="eyebrow">CANAL</span>
              <h1>{activeChannel.name}</h1>
              {activeChannel.description && <p>{activeChannel.description}</p>}
            </div>
            {activeChannel.owner_id !== userId && (
              <button className={`channel-follow-button ${followedIds.has(activeChannel.id) ? 'channel-following' : ''}`} disabled={busy} onClick={() => void toggleFollow(activeChannel)} type="button">
                {followedIds.has(activeChannel.id) ? 'Deixar de seguir' : 'Seguir'}
              </button>
            )}
          </header>
          <div className="channel-post-list">
            {loadingPosts ? <div className="list-state"><LoaderCircle className="spin" size={19} />Carregando publicações...</div> : posts.length ? posts.map((post) => {
              const mediaUrl = publicMediaUrl(post.media_path)
              return (
                <article className="channel-post" key={post.id}>
                  <div className="channel-post-heading"><strong>{activeChannel.name}</strong><time>{postTime(post.created_at)}</time></div>
                  {post.body && <p className="channel-post-body">{post.body}</p>}
                  {post.post_type === 'link' && post.link_url && <a className="channel-post-link" href={post.link_url} rel="noreferrer" target="_blank"><Link2 size={16} />{post.link_url}<ArrowUpRight size={15} /></a>}
                  {mediaUrl && post.post_type === 'image' && <img className="channel-post-image" alt="Imagem publicada no canal" loading="lazy" src={mediaUrl} />}
                  {mediaUrl && post.post_type === 'video' && <video className="channel-post-video" controls playsInline preload="metadata" src={mediaUrl} />}
                  {mediaUrl && post.post_type === 'audio' && <audio className="channel-post-audio" controls preload="metadata" src={mediaUrl} />}
                </article>
              )
            }) : <div className="channel-empty"><Radio size={24} /><strong>Ainda não há publicações</strong><span>Quando houver novidades, elas aparecerão aqui.</span></div>}
          </div>
          {activeChannel.owner_id === userId && (
            <form className="channel-composer" onSubmit={(event) => void publishPost(event)}>
              <input
                ref={postFileRef}
                accept="image/jpeg,image/png,image/gif,image/webp,video/mp4,video/webm,video/quicktime,audio/mp4,audio/x-m4a,audio/aac,audio/webm,audio/ogg,audio/mpeg"
                aria-label="Selecionar mídia para publicação"
                className="visually-hidden"
                onChange={(event) => { setPostFile(event.currentTarget.files?.[0] ?? null); event.currentTarget.value = '' }}
                type="file"
              />
              <textarea aria-label="Escreva uma publicação" maxLength={4000} onChange={(event) => setPostText(event.target.value)} placeholder="Compartilhe uma novidade..." rows={2} value={postText} />
              <div className="channel-composer-actions">
                <button aria-label="Adicionar foto, vídeo ou áudio" className="composer-tool-button" disabled={busy} onClick={() => postFileRef.current?.click()} title="Adicionar foto, vídeo ou áudio" type="button">
                  {postFile ? <span className="channel-file-selected">{postFile.name}</span> : <ImagePlus size={19} />}
                </button>
                <span className="channel-composer-hint"><Link2 size={14} /> Links são detectados automaticamente</span>
                <button aria-label="Publicar" className="send-button" disabled={busy || (!postText.trim() && !postFile)} type="submit">{busy ? <LoaderCircle className="spin" size={17} /> : <Send size={17} />}</button>
              </div>
            </form>
          )}
        </section>
      ) : (
        <section className="channel-list-page">
          <div className="channel-list-intro"><span className="eyebrow">SUA REDE</span><h1>Canais</h1><p>Acompanhe os canais que você segue e descubra novas novidades.</p></div>
          <label className="channel-search"><Search size={17} /><input aria-label="Buscar canais" onChange={(event) => setSearch(event.target.value)} placeholder="Buscar canais..." value={search} />{search && <button aria-label="Limpar busca" onClick={() => setSearch('')} type="button"><X size={15} /></button>}</label>
          {search.trim().length >= 2 ? (
            <div className="channel-section"><h2>Descobrir canais</h2>{discoverResults.length ? discoverResults.map((channel) => channelRow(channel, true)) : <p className="empty-hint">Nenhum canal encontrado para essa busca.</p>}</div>
          ) : (
            <>
              <div className="channel-section"><h2>Seguindo e administrando</h2>
                {loadingChannels ? <div className="list-state"><LoaderCircle className="spin" size={19} />Carregando canais...</div> : channels.length ? channels.map((channel) => channelRow(channel)) : <div className="channel-empty channel-list-empty"><Radio size={24} /><strong>Você ainda não segue canais</strong><span>Busque canais para descobrir e seguir ou crie o seu.</span></div>}
              </div>
              <div className="channel-discover-hint"><Search size={16} /> Digite pelo menos 2 caracteres para descobrir canais cadastrados.</div>
            </>
          )}
        </section>
      )}

      {showCreate && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowCreate(false) }}>
          <section aria-labelledby="create-channel-title" aria-modal="true" className="new-chat-modal channel-create-modal" role="dialog">
            <header className="modal-header"><div><span className="eyebrow">CRIE SEU ESPAÇO</span><h2 id="create-channel-title">Criar canal</h2></div><button aria-label="Fechar" className="icon-button" onClick={() => setShowCreate(false)} type="button"><X size={19} /></button></header>
            <form className="settings-form" onSubmit={(event) => void createChannel(event)}>
              <label className="field-label">Nome do canal<input autoFocus maxLength={60} onChange={(event) => setChannelName(event.target.value)} required value={channelName} /></label>
              <label className="field-label">Descrição<textarea maxLength={500} onChange={(event) => setChannelDescription(event.target.value)} rows={3} value={channelDescription} /></label>
              <input ref={channelPhotoRef} accept="image/jpeg,image/png,image/gif,image/webp" aria-label="Selecionar foto do canal" className="visually-hidden" onChange={(event) => { setChannelPhoto(event.currentTarget.files?.[0] ?? null); event.currentTarget.value = '' }} type="file" />
              <button className="channel-photo-button" onClick={() => channelPhotoRef.current?.click()} type="button"><ImagePlus size={17} />{channelPhoto?.name ?? 'Adicionar foto opcional'}</button>
              <button className="primary-button compact-button" disabled={busy || !channelName.trim()} type="submit">{busy ? <LoaderCircle className="spin" size={16} /> : <Plus size={16} />} Criar canal</button>
            </form>
          </section>
        </div>
      )}
    </main>
  )
}
