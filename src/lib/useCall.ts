import { useCallback, useEffect, useRef, useState } from 'react'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { supabase } from './supabase'

export type CallMode = 'voice' | 'video'
export type CallStatus = 'idle' | 'incoming' | 'calling' | 'connecting' | 'active'

export type CallConversation = {
  id: string
  contactId: string
  contactName: string
}

export type ActiveCall = CallConversation & {
  mode: CallMode
}

type SignalKind = 'offer' | 'answer' | 'ice' | 'decline' | 'hangup' | 'busy'

type CallSignal = {
  conversation_id: string
  from: string
  to: string
  kind: SignalKind
  mode?: CallMode
  description?: RTCSessionDescriptionInit
  candidate?: RTCIceCandidateInit
}

type OutgoingSignal = Omit<CallSignal, 'conversation_id' | 'from' | 'to'>

const STUN_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
]

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isCallSignal(value: unknown): value is CallSignal {
  if (!isRecord(value)
    || typeof value.conversation_id !== 'string'
    || typeof value.from !== 'string'
    || typeof value.to !== 'string'
    || !['offer', 'answer', 'ice', 'decline', 'hangup', 'busy'].includes(String(value.kind))
  ) return false

  if (value.kind === 'offer') {
    return (value.mode === 'voice' || value.mode === 'video')
      && isRecord(value.description)
      && value.description.type === 'offer'
      && typeof value.description.sdp === 'string'
  }
  if (value.kind === 'answer') {
    return isRecord(value.description)
      && value.description.type === 'answer'
      && typeof value.description.sdp === 'string'
  }
  if (value.kind === 'ice') {
    return isRecord(value.candidate) && typeof value.candidate.candidate === 'string'
  }
  return true
}

export function useCall(conversations: CallConversation[], userId: string | undefined, onError: (message: string) => void) {
  const [status, setStatusState] = useState<CallStatus>('idle')
  const [call, setCallState] = useState<ActiveCall | null>(null)
  const [localStream, setLocalStream] = useState<MediaStream | null>(null)
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null)
  const [muted, setMuted] = useState(false)
  const [cameraOff, setCameraOff] = useState(false)
  const [duration, setDuration] = useState(0)
  const [readyConversationIds, setReadyConversationIds] = useState<Set<string>>(() => new Set())

  const statusRef = useRef<CallStatus>('idle')
  const callRef = useRef<ActiveCall | null>(null)
  const channelsRef = useRef(new Map<string, RealtimeChannel>())
  const peerConnectionsRef = useRef<RTCPeerConnection | null>(null)
  const localStreamRef = useRef<MediaStream | null>(null)
  const pendingOfferRef = useRef<RTCSessionDescriptionInit | null>(null)
  const pendingCandidatesRef = useRef<RTCIceCandidateInit[]>([])
  const localCandidatesRef = useRef<RTCIceCandidateInit[]>([])
  const localSignalReadyRef = useRef(false)
  const callGenerationRef = useRef(0)
  const onErrorRef = useRef(onError)
  const conversationsRef = useRef(conversations)
  const channelReadyRef = useRef(new Set<string>())
  const conversationKey = conversations.map((item) => item.id).sort().join(',')

  onErrorRef.current = onError
  conversationsRef.current = conversations

  const setStatus = useCallback((nextStatus: CallStatus) => {
    statusRef.current = nextStatus
    setStatusState(nextStatus)
  }, [])

  const setCall = useCallback((nextCall: ActiveCall | null) => {
    callRef.current = nextCall
    setCallState(nextCall)
  }, [])

  const sendSignal = useCallback(async (conversation: CallConversation, signal: OutgoingSignal) => {
    const channel = channelsRef.current.get(conversation.id)
    if (!channel || !userId) throw new Error('A sinalização da chamada não está conectada.')
    const result = await channel.send({
      type: 'broadcast',
      event: 'call-signal',
      payload: {
        ...signal,
        conversation_id: conversation.id,
        from: userId,
        to: conversation.contactId,
      },
    })
    if (result !== 'ok') throw new Error('Não foi possível enviar a sinalização da chamada.')
  }, [userId])

  const clearCall = useCallback(() => {
    callGenerationRef.current += 1
    peerConnectionsRef.current?.close()
    peerConnectionsRef.current = null
    localStreamRef.current?.getTracks().forEach((track) => track.stop())
    localStreamRef.current = null
    setLocalStream(null)
    setRemoteStream(null)
    setCall(null)
    setStatus('idle')
    setMuted(false)
    setCameraOff(false)
    setDuration(0)
    pendingOfferRef.current = null
    pendingCandidatesRef.current = []
    localCandidatesRef.current = []
    localSignalReadyRef.current = false
  }, [setCall, setStatus])

  const queueOrAddCandidate = useCallback(async (candidate: RTCIceCandidateInit) => {
    const peerConnection = peerConnectionsRef.current
    if (!peerConnection?.remoteDescription) {
      pendingCandidatesRef.current.push(candidate)
      return
    }
    await peerConnection.addIceCandidate(candidate)
  }, [])

  const flushCandidates = useCallback(async (peerConnection: RTCPeerConnection) => {
    const candidates = pendingCandidatesRef.current.splice(0)
    for (const candidate of candidates) await peerConnection.addIceCandidate(candidate)
  }, [])

  const flushLocalCandidates = useCallback(async (conversation: CallConversation) => {
    localSignalReadyRef.current = true
    const candidates = localCandidatesRef.current.splice(0)
    for (const candidate of candidates) await sendSignal(conversation, { kind: 'ice', candidate })
  }, [sendSignal])

  const handleSignal = useCallback(async (
    payload: unknown,
    conversation: CallConversation,
  ) => {
    if (!isCallSignal(payload)
      || payload.conversation_id !== conversation.id
      || payload.from !== conversation.contactId
      || payload.to !== userId
    ) return

    const currentCall = callRef.current
    if (payload.kind === 'offer') {
      if (statusRef.current !== 'idle') {
        await sendSignal(conversation, { kind: 'busy' })
        return
      }
      if (!payload.description || (payload.mode !== 'voice' && payload.mode !== 'video')) return
      pendingOfferRef.current = payload.description
      setCall({ ...conversation, mode: payload.mode })
      setStatus('incoming')
      return
    }

    if (!currentCall || currentCall.id !== conversation.id || currentCall.contactId !== payload.from) return

    if (payload.kind === 'answer' && payload.description && peerConnectionsRef.current) {
      setStatus('connecting')
      await peerConnectionsRef.current.setRemoteDescription(payload.description)
      await flushCandidates(peerConnectionsRef.current)
    } else if (payload.kind === 'ice' && payload.candidate) {
      await queueOrAddCandidate(payload.candidate)
    } else if (payload.kind === 'decline') {
      clearCall()
      onErrorRef.current('A chamada foi recusada.')
    } else if (payload.kind === 'busy') {
      clearCall()
      onErrorRef.current('A pessoa já está em outra chamada.')
    } else if (payload.kind === 'hangup') {
      clearCall()
    }
  }, [clearCall, flushCandidates, queueOrAddCandidate, sendSignal, setCall, setStatus, userId])

  useEffect(() => {
    if (!supabase || !userId || !conversationKey) {
      setReadyConversationIds(new Set())
      channelReadyRef.current.clear()
      return
    }
    const client = supabase

    const channels = conversationsRef.current.map((item) => {
      const conversation: CallConversation = {
        id: item.id,
        contactId: item.contactId,
        contactName: item.contactName,
      }
      const channel = client
        .channel(`call:${conversation.id}`, {
          config: { private: true, broadcast: { self: false } },
        })
        .on('broadcast', { event: 'call-signal' }, ({ payload }) => {
          void handleSignal(payload, conversation).catch((caught: unknown) => {
            onErrorRef.current(caught instanceof Error ? caught.message : 'Erro ao processar a chamada.')
          })
        })
        .subscribe((subscriptionStatus) => {
          if (subscriptionStatus === 'SUBSCRIBED') {
            channelReadyRef.current.add(conversation.id)
            setReadyConversationIds(new Set(channelReadyRef.current))
          } else if (subscriptionStatus === 'CHANNEL_ERROR' || subscriptionStatus === 'TIMED_OUT') {
            channelReadyRef.current.delete(conversation.id)
            setReadyConversationIds(new Set(channelReadyRef.current))
            onErrorRef.current('Não foi possível conectar a sinalização de chamadas.')
          }
        })
      channelsRef.current.set(conversation.id, channel)
      return [conversation.id, channel] as const
    })

    return () => {
      for (const [conversationId, channel] of channels) {
        channelReadyRef.current.delete(conversationId)
        channelsRef.current.delete(conversationId)
        void client.removeChannel(channel)
      }
      setReadyConversationIds(new Set(channelReadyRef.current))
    }
  }, [conversationKey, handleSignal, userId])

  const createPeerConnection = useCallback((conversation: CallConversation) => {
    const peerConnection = new RTCPeerConnection({ iceServers: STUN_SERVERS })
    peerConnectionsRef.current = peerConnection
    peerConnection.onicecandidate = (event) => {
      if (!event.candidate) return
      const candidate = event.candidate.toJSON()
      if (!localSignalReadyRef.current) {
        localCandidatesRef.current.push(candidate)
        return
      }
      void sendSignal(conversation, { kind: 'ice', candidate }).catch((caught: unknown) => {
        onErrorRef.current(caught instanceof Error ? caught.message : 'Não foi possível enviar a conexão da chamada.')
      })
    }
    peerConnection.ontrack = (event) => {
      setRemoteStream((current) => {
        if (current) {
          if (!current.getTracks().some((track) => track.id === event.track.id)) current.addTrack(event.track)
          return current
        }
        return event.streams[0] ?? new MediaStream([event.track])
      })
    }
    peerConnection.onconnectionstatechange = () => {
      if (peerConnection.connectionState === 'connected') setStatus('active')
      if (peerConnection.connectionState === 'failed') {
        onErrorRef.current('A conexão da chamada falhou. Verifique a rede e tente novamente.')
        const activeCall = callRef.current
        if (activeCall) {
          void sendSignal(activeCall, { kind: 'hangup' }).catch((caught: unknown) => {
            onErrorRef.current(caught instanceof Error ? caught.message : 'Não foi possível sinalizar o encerramento da chamada.')
          })
        }
        clearCall()
      }
    }
    return peerConnection
  }, [clearCall, sendSignal, setStatus])

  const getLocalMedia = useCallback(async (mode: CallMode) => {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Este navegador não permite chamadas de voz ou vídeo.')
    }
    return navigator.mediaDevices.getUserMedia({
      audio: true,
      video: mode === 'video' ? { facingMode: 'user' } : false,
    })
  }, [])

  const startCall = useCallback(async (conversation: CallConversation, mode: CallMode) => {
    if (!channelReadyRef.current.has(conversation.id)) {
      onErrorRef.current('Aguarde a conexão segura antes de iniciar a chamada.')
      return
    }
    if (statusRef.current !== 'idle') return

    const generation = ++callGenerationRef.current
    const nextCall = { ...conversation, mode }
    setCall(nextCall)
    setStatus('calling')
    localSignalReadyRef.current = false
    localCandidatesRef.current = []
    try {
      const stream = await getLocalMedia(mode)
      if (generation !== callGenerationRef.current) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      localStreamRef.current = stream
      setLocalStream(stream)
      const peerConnection = createPeerConnection(conversation)
      stream.getTracks().forEach((track) => peerConnection.addTrack(track, stream))
      const offer = await peerConnection.createOffer()
      if (generation !== callGenerationRef.current) return
      await peerConnection.setLocalDescription(offer)
      if (!peerConnection.localDescription) throw new Error('Não foi possível preparar a chamada.')
      await sendSignal(conversation, {
        kind: 'offer',
        mode,
        description: peerConnection.localDescription.toJSON(),
      })
      await flushLocalCandidates(conversation)
    } catch (caught) {
      if (generation !== callGenerationRef.current) return
      clearCall()
      onErrorRef.current(caught instanceof Error ? caught.message : 'Não foi possível iniciar a chamada.')
    }
  }, [clearCall, createPeerConnection, flushLocalCandidates, getLocalMedia, sendSignal, setCall, setStatus])

  const acceptCall = useCallback(async () => {
    const incomingCall = callRef.current
    const offer = pendingOfferRef.current
    if (!incomingCall || !offer || statusRef.current !== 'incoming') return
    const generation = callGenerationRef.current
    setStatus('connecting')
    localSignalReadyRef.current = false
    localCandidatesRef.current = []
    try {
      const stream = await getLocalMedia(incomingCall.mode)
      if (generation !== callGenerationRef.current) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      localStreamRef.current = stream
      setLocalStream(stream)
      const peerConnection = createPeerConnection(incomingCall)
      await peerConnection.setRemoteDescription(offer)
      stream.getTracks().forEach((track) => peerConnection.addTrack(track, stream))
      await flushCandidates(peerConnection)
      const answer = await peerConnection.createAnswer()
      await peerConnection.setLocalDescription(answer)
      if (!peerConnection.localDescription) throw new Error('Não foi possível aceitar a chamada.')
      await sendSignal(incomingCall, {
        kind: 'answer',
        description: peerConnection.localDescription.toJSON(),
      })
      await flushLocalCandidates(incomingCall)
    } catch (caught) {
      if (generation !== callGenerationRef.current) return
      clearCall()
      onErrorRef.current(caught instanceof Error ? caught.message : 'Não foi possível aceitar a chamada.')
    }
  }, [clearCall, createPeerConnection, flushCandidates, flushLocalCandidates, getLocalMedia, sendSignal, setStatus])

  const rejectCall = useCallback(async () => {
    const incomingCall = callRef.current
    if (incomingCall) {
      try {
        await sendSignal(incomingCall, { kind: 'decline' })
      } catch (caught) {
        onErrorRef.current(caught instanceof Error ? caught.message : 'Não foi possível recusar a chamada.')
      }
    }
    clearCall()
  }, [clearCall, sendSignal])

  const endCall = useCallback(async () => {
    const currentCall = callRef.current
    if (currentCall) {
      try {
        await sendSignal(currentCall, { kind: 'hangup' })
      } catch (caught) {
        onErrorRef.current(caught instanceof Error ? caught.message : 'Não foi possível encerrar a chamada.')
      }
    }
    clearCall()
  }, [clearCall, sendSignal])

  const toggleMute = useCallback(() => {
    const nextMuted = !muted
    localStreamRef.current?.getAudioTracks().forEach((track) => { track.enabled = !nextMuted })
    setMuted(nextMuted)
  }, [muted])

  const toggleCamera = useCallback(() => {
    const nextCameraOff = !cameraOff
    localStreamRef.current?.getVideoTracks().forEach((track) => { track.enabled = !nextCameraOff })
    setCameraOff(nextCameraOff)
  }, [cameraOff])

  useEffect(() => {
    if (status !== 'active') return
    const timer = window.setInterval(() => setDuration((elapsed) => elapsed + 1), 1000)
    return () => window.clearInterval(timer)
  }, [status])

  useEffect(() => () => {
    const activeCall = callRef.current
    if (activeCall) {
      void sendSignal(activeCall, { kind: 'hangup' }).catch((caught: unknown) => {
        console.error('Não foi possível notificar o outro participante sobre o encerramento da chamada:', caught)
      })
    }
    clearCall()
    for (const channel of channelsRef.current.values()) void supabase?.removeChannel(channel)
    channelsRef.current.clear()
  }, [clearCall, sendSignal])

  return {
    status,
    call,
    localStream,
    remoteStream,
    muted,
    cameraOff,
    duration,
    readyConversationIds,
    startCall,
    acceptCall,
    rejectCall,
    endCall,
    toggleMute,
    toggleCamera,
  }
}
