import type { Profile } from '../types'
import { useEffect, useState } from 'react'

export function Avatar({
  profile,
  size = 'normal',
}: {
  profile: Pick<Profile, 'display_name' | 'username' | 'avatar_url'>
  size?: 'normal' | 'small' | 'large'
}) {
  const [imageFailed, setImageFailed] = useState(false)
  useEffect(() => setImageFailed(false), [profile.avatar_url])
  const initials = (profile.display_name || profile.username).trim().slice(0, 1).toUpperCase()
  return (
    <div className={`avatar avatar-${size}`} aria-label={profile.display_name || profile.username}>
      {profile.avatar_url && !imageFailed ? <img src={profile.avatar_url} alt="" onError={() => setImageFailed(true)} /> : initials}
    </div>
  )
}
