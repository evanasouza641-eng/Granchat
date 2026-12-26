import { useEffect, useRef } from 'react'
import {
  Camera,
  CameraOff,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Video,
  VideoOff,
} from 'lucide-react'
import type { ActiveCall, CallStatus } from './lib/useCall'
import type { Profile } from './types'
import { Avatar } from './components/Avatar'

type CallOverlayProps = {
  call: ActiveCall
  status: CallStatus
  profile: Profile
  localStream: MediaStream | null
  remoteStream: MediaStream | null
  muted: boolean
  cameraOff: boolean
  duration: number
  onAccept: () => void
  onReject: () => void
  onEnd: () => void
  onToggleMute: () => void
  onToggleCamera: () => void
}

function formatDuration(seconds: number) {
  const minutes = Math.floor(seconds / 60).toString().padStart(2, '0')
  const remainder = (seconds % 60).toString().padStart(2, '0')
  return `${minutes}:${remainder}`
}

export default function CallOverlay({
  call,
  status,
  profile,
  localStream,
  remoteStream,
  muted,
  cameraOff,
  duration,
  onAccept,
  onReject,
  onEnd,
  onToggleMute,
  onToggleCamera,
}: CallOverlayProps) {
  const remoteAudioRef = useRef<HTMLAudioElement>(null)
  const remoteVideoRef = useRef<HTMLVideoElement>(null)
  const localVideoRef = useRef<HTMLVideoElement>(null)
  const incoming = status === 'incoming'
  const videoCall = call.mode === 'video'
  const label = incoming
    ? `Chamada de ${videoCall ? 'vídeo' : 'voz'} recebida`
    : status === 'calling'
      ? 'Chamando...'
      : status === 'connecting'
        ? 'Conectando...'
        : formatDuration(duration)

  useEffect(() => {
    if (remoteAudioRef.current) remoteAudioRef.current.srcObject = remoteStream
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = remoteStream
    if (localVideoRef.current) localVideoRef.current.srcObject = localStream
  }, [localStream, remoteStream])

  return (
    <div className={`call-backdrop ${videoCall ? 'call-video-mode' : ''}`}>
      <section aria-label={label} aria-modal="true" className="call-card" role="dialog">
        <audio autoPlay muted={videoCall} ref={remoteAudioRef} />
        {videoCall ? (
          <div className="call-video-stage">
            {remoteStream ? (
              <video autoPlay className="remote-video" playsInline ref={remoteVideoRef} />
            ) : (
              <div className="call-video-placeholder">
                <Avatar profile={profile} size="large" />
                <span>{profile.display_name}</span>
              </div>
            )}
            {localStream && !cameraOff && (
              <video autoPlay className="local-video" muted playsInline ref={localVideoRef} />
            )}
            {(!localStream || cameraOff) && <div className="local-video-off"><VideoOff size={18} /></div>}
          </div>
        ) : (
          <div className="call-avatar-wrap"><Avatar profile={profile} size="large" /></div>
        )}
        <div className="call-details">
          <strong>{profile.display_name}</strong>
          <span>{label}</span>
        </div>
        <div className="call-controls">
          {incoming ? (
            <>
              <button aria-label="Recusar chamada" className="call-control call-control-end" onClick={onReject} type="button">
                <PhoneOff size={20} />
                <span>Recusar</span>
              </button>
              <button aria-label="Aceitar chamada" className="call-control call-control-accept" onClick={onAccept} type="button">
                {videoCall ? <Video size={20} /> : <Phone size={20} />}
                <span>Aceitar</span>
              </button>
            </>
          ) : (
            <>
              {(status === 'active' || status === 'connecting') && (
                <button aria-label={muted ? 'Ativar microfone' : 'Silenciar microfone'} className={`call-control ${muted ? 'call-control-muted' : ''}`} onClick={onToggleMute} type="button">
                  {muted ? <MicOff size={19} /> : <Mic size={19} />}
                  <span>{muted ? 'Ativar som' : 'Silenciar'}</span>
                </button>
              )}
              {videoCall && (status === 'active' || status === 'connecting') && (
                <button aria-label={cameraOff ? 'Ativar câmera' : 'Desativar câmera'} className={`call-control ${cameraOff ? 'call-control-muted' : ''}`} onClick={onToggleCamera} type="button">
                  {cameraOff ? <CameraOff size={19} /> : <Camera size={19} />}
                  <span>{cameraOff ? 'Ativar câmera' : 'Câmera'}</span>
                </button>
              )}
              <button aria-label="Encerrar chamada" className="call-control call-control-end" onClick={onEnd} type="button">
                <PhoneOff size={20} />
                <span>Encerrar</span>
              </button>
            </>
          )}
        </div>
      </section>
    </div>
  )
}
